if !valid(&id) { return "ERROR: not a peer id".to_string(); }
forget_version(&id);
deliver(&id);
"OK".to_string()
}

// ---- shared by send / receive / history / chats ----

pub const MAX_TEXT: usize = 16000;
static FILES: Mutex<()> = Mutex::new(());
static BUSY: Mutex<Vec<String>> = Mutex::new(Vec::new());
static NEXT: AtomicUsize = AtomicUsize::new(0);

/// A peer id is a uuid; this is also what keeps it safe as a file name.
pub fn valid(peer: &str) -> bool {
  peer.len() == 36 && peer.chars().all(|c| c.is_ascii_hexdigit() || c == '-')
}

pub fn new_id() -> String {
  format!("{:x}-{:x}-{:x}", time(), std::process::id(), NEXT.fetch_add(1, Ordering::SeqCst))
}

fn path(peer: &str) -> PathBuf {
  let root = DataStore::new().root.parent().unwrap().to_path_buf();
  root.join("runtime").join("peerchat").join("chats").join(format!("{}.jsonl", peer))
}

/// One conversation = one append-only file of rows: a message {id, me, text, time}
/// or a delivery receipt {ack: <message id>, time}.
pub fn append(peer: &str, row: &DataObject) {
  let _g = FILES.lock().unwrap_or_else(|e| e.into_inner());
  let p = path(peer);
  let _ = std::fs::create_dir_all(p.parent().unwrap());
  let mut f = std::fs::OpenOptions::new().create(true).append(true).open(&p).expect("cannot open chat file");
  writeln!(f, "{}", row.to_string().replace('\n', " ")).expect("cannot write chat file");
}

/// Every row of one conversation, in file order.
pub fn rows(peer: &str) -> Vec<DataObject> {
  let mut out = Vec::new();
  if let Ok(s) = std::fs::read_to_string(path(peer)) {
    for line in s.lines() {
      if !line.starts_with('{') { continue; }
      if let Ok(r) = DataObject::try_from_string(line) { out.push(r); }
    }
  }
  out
}

/// The conversation folded: messages in arrival order, with the events
/// (version 2: edit, del, react) applied. Each message is {id, me, text,
/// time, sent} plus, when present, ents (formatting), reply {id, me},
/// edited, rx [{e, me}] and file. sent: incoming always true; mine true once
/// the peer acknowledged it. Ids are unique per sender, so a message is
/// keyed by (me, id).
pub fn messages(peer: &str) -> Vec<DataObject> {
  let rows = rows(peer);
  let mut acked: HashSet<String> = HashSet::new();
  for r in rows.iter() { if let Ok(a) = r.try_get_string("ack") { acked.insert(a); } }
  let mut out: Vec<DataObject> = Vec::new();
  let find = |out: &Vec<DataObject>, me: bool, id: &str| out.iter().position(|m| m.get_boolean("me") == me && m.get_string("id") == id);
  for r in rows.into_iter() {
    if r.has("ack") { continue; }
    let me = r.try_get_boolean("me").unwrap_or(false);
    let ev = r.try_get_string("ev").unwrap_or_default();
    if ev.is_empty() {
      if !r.has("id") || !r.has("text") { continue; }
      let mut m = r.clone();
      m.put_boolean("me", me);
      m.put_boolean("sent", !me || acked.contains(&r.get_string("id")));
      if m.has("rme") {
        let mut q = DataObject::new();
        q.put_string("id", &m.get_string("reply"));
        q.put_boolean("me", m.get_boolean("rme"));
        m.remove_property("rme");
        m.put_object("reply", q);
      }
      m.remove_property("sent_time");
      out.push(m);
      continue;
    }
    let target = r.try_get_string("target").unwrap_or_default();
    let tme = r.try_get_boolean("tme").unwrap_or(false);
    let Some(k) = find(&out, tme, &target) else { continue };
    if ev == "edit" {
      // Only the author may edit a message.
      if tme != me { continue; }
      let mut m = out[k].clone();
      m.put_string("text", &r.get_string("text"));
      if r.has("ents") { m.put_array("ents", r.get_array("ents")); } else { m.remove_property("ents"); }
      m.put_boolean("edited", true);
      out[k] = m;
    }
    else if ev == "del" { out.remove(k); }
    else if ev == "react" {
      // One reaction per person per message; "" takes it back.
      let m = out[k].clone();
      let mut rx = DataArray::new();
      if m.has("rx") { for x in m.get_array("rx").objects() { let x = x.object(); if x.get_boolean("me") != me { rx.push_object(x); } } }
      let e = r.try_get_string("emoji").unwrap_or_default();
      if !e.is_empty() { let mut x = DataObject::new(); x.put_string("e", &e); x.put_boolean("me", me); rx.push_object(x); }
      let mut m = m;
      m.put_array("rx", rx);
      out[k] = m;
    }
  }
  out
}

/// The message with this id, if it is still there: mine first, then theirs.
pub fn find_msg(peer: &str, id: &str) -> Option<DataObject> {
  let all = messages(peer);
  all.iter().find(|m| m.get_boolean("me") && m.get_string("id") == id).cloned()
    .or_else(|| all.iter().find(|m| !m.get_boolean("me") && m.get_string("id") == id).cloned())
}

/// True when a row from the peer with this id is already stored.
pub fn seen(peer: &str, id: &str) -> bool {
  rows(peer).iter().any(|r| !r.try_get_boolean("me").unwrap_or(false) && !r.has("ack") && r.try_get_string("id").unwrap_or_default() == id)
}

/// Formatting entities, cleaned: [{t, o, l}] over the text in UTF-16 units
/// (as the browser counts), t one of b i u s code pre quote spoiler link date;
/// link carries u (http, https or mailto), date carries d (epoch ms).
/// Anything else is dropped, so a peer can never send markup.
pub fn clean_ents(text: &str, ents: &DataArray) -> DataArray {
  let len = text.encode_utf16().count() as i64;
  let mut out = DataArray::new();
  for e in ents.objects().into_iter().take(200) {
    if !e.is_object() { continue; }
    let e = e.object();
    let t = e.try_get_string("t").unwrap_or_default();
    if !["b", "i", "u", "s", "code", "pre", "quote", "spoiler", "link", "date"].contains(&t.as_str()) { continue; }
    let o = e.try_get_int("o").unwrap_or(-1);
    let l = e.try_get_int("l").unwrap_or(0);
    if o < 0 || l <= 0 || o + l > len { continue; }
    let mut c = DataObject::new();
    c.put_string("t", &t); c.put_int("o", o); c.put_int("l", l);
    if t == "link" {
      let u = e.try_get_string("u").unwrap_or_default();
      let lu = u.to_lowercase();
      if u.len() > 2048 || !(lu.starts_with("https://") || lu.starts_with("http://") || lu.starts_with("mailto:")) { continue; }
      c.put_string("u", &u);
    }
    if t == "date" {
      let d = e.try_get_int("d").unwrap_or(0);
      if d <= 0 { continue; }
      c.put_int("d", d);
    }
    out.push_object(c);
  }
  out
}

/// After an edit or a delete: the chat list's preview follows the newest message left.
pub fn refresh_last(peer: &str) {
  let all = messages(peer);
  let _g = FILES.lock().unwrap_or_else(|e| e.into_inner());
  let mut st = state();
  let mut e = if st.has(peer) { st.get_object(peer) } else { DataObject::new() };
  match all.last() {
    Some(m) => {
      let short: String = preview(m).chars().take(120).collect();
      e.put_string("last", &short);
      e.put_int("time", m.get_int("time"));
      e.put_boolean("last_me", m.get_boolean("me"));
    }
    None => { e.put_string("last", ""); e.put_boolean("last_me", false); }
  }
  st.put_object(peer, e);
  save_state(st);
}

/// What the chat list shows for a message.
pub fn preview(m: &DataObject) -> String {
  m.get_string("text")
}

/// Unread count and last message per peer: one small record in the runtime library.
pub fn state() -> DataObject {
  let store = DataStore::new();
  if store.exists("runtime", "peerchat_state") { store.get_data("runtime", "peerchat_state").get_object("data") }
  else { DataObject::new() }
}

/// unread: 1 = one more, -1 = reset to zero, 0 = unchanged. Empty text leaves `last` alone.
pub fn touch(peer: &str, text: &str, when: i64, unread: i64) {
  let _g = FILES.lock().unwrap_or_else(|e| e.into_inner());
  let mut st = state();
  let mut e = if st.has(peer) { st.get_object(peer) } else { DataObject::new() };
  let n = e.try_get_int("unread").unwrap_or(0);
  if unread < 0 && n == 0 && text.is_empty() { return; }
  e.put_int("unread", if unread < 0 { 0 } else { n + unread });
  if !text.is_empty() {
    let short: String = text.chars().take(120).collect();
    e.put_string("last", &short);
    e.put_int("time", when);
    e.put_boolean("last_me", unread == 0);
  }
  st.put_object(peer, e);
  save_state(st);
}

fn save_state(st: DataObject) {
  let mut rec = DataObject::new();
  rec.put_string("id", "peerchat_state");
  rec.put_object("data", st);
  rec.put_string("username", "system");
  rec.put_int("time", time());
  rec.put_array("readers", DataArray::new());
  rec.put_array("writers", DataArray::new());
  DataStore::new().set_data("runtime", "peerchat_state", rec);
}

/// This device's own settings for one chat, kept in the same state record:
/// mute (0 = alerts on, -1 = muted until turned back on, otherwise muted
/// until that epoch-ms time) and bg (a background preset name, "" = none).
/// Never sent to the other device.
pub fn prefs(peer: &str) -> DataObject {
  let st = state();
  let e = if st.has(peer) { st.get_object(peer) } else { DataObject::new() };
  let mut o = DataObject::new();
  o.put_int("mute", e.try_get_int("mute").unwrap_or(0));
  o.put_string("bg", &e.try_get_string("bg").unwrap_or_default());
  o
}

/// Merge the given settings into one chat's entry. Unknown keys are ignored.
pub fn set_prefs(peer: &str, s: &DataObject) -> DataObject {
  {
    let _g = FILES.lock().unwrap_or_else(|e| e.into_inner());
    let mut st = state();
    let mut e = if st.has(peer) { st.get_object(peer) } else { DataObject::new() };
    if let Ok(m) = s.try_get_int("mute") { e.put_int("mute", if m < -1 { 0 } else { m }); }
    if let Ok(b) = s.try_get_string("bg") {
      let ok = b.len() <= 32 && b.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
      if ok { e.put_string("bg", &b); }
    }
    st.put_object(peer, e);
    save_state(st);
  }
  prefs(peer)
}

/// True while alerts for this chat are muted.
pub fn muted(peer: &str) -> bool {
  let m = prefs(peer).get_int("mute");
  m == -1 || m > time()
}

/// Every peer that has a conversation file on this device.
pub fn chat_peers() -> Vec<String> {
  let mut out = Vec::new();
  if let Ok(rd) = std::fs::read_dir(path("00000000-0000-0000-0000-000000000000").parent().unwrap()) {
    for f in rd.flatten() {
      let n = f.file_name().to_string_lossy().to_string();
      if let Some(p) = n.strip_suffix(".jsonl") { if valid(p) { out.push(p.to_string()); } }
    }
  }
  out
}

/// Newbound's Alerts ("peerchat.message", _ASSETS/alerts.json): a pop-up on
/// any open page, or a system notification. A page showing this chat claims
/// the tag, so it gets none; a muted chat raises none. An older Newbound has
/// no NOTIFY handler, and the event goes nowhere.
pub fn alert(peer: &str, text: &str) {
  if muted(peer) { return; }
  let name = crate::api::peer::peer::peers().objects().into_iter().map(|p| p.object())
    .find(|p| p.try_get_string("id").unwrap_or_default() == peer)
    .and_then(|p| p.try_get_string("name").ok()).unwrap_or(peer.to_string());
  let mut a = DataObject::new();
  a.put_string("kind", "peerchat.message");
  a.put_string("title", &name);
  a.put_string("body", text);
  a.put_string("url", &format!("../peerchat/index.html#{}", peer));
  a.put_string("tag", &format!("peerchat-{}", peer));
  let mut d = DataObject::new();
  d.put_object("alert", a);
  fire_event("app", "NOTIFY", d);
}

static PROBING: Mutex<Vec<String>> = Mutex::new(Vec::new());
/// Learn a connected peer's version in the background (for the page's
/// "older Peerchat" note); the page hears about it through the MESSAGE event.
pub fn probe_version(peer: &str) {
  if known_version(peer) > 0 { return; }
  {
    let mut p = PROBING.lock().unwrap_or_else(|e| e.into_inner());
    if p.iter().any(|x| x == peer) { return; }
    p.push(peer.to_string());
  }
  let peer = peer.to_string();
  std::thread::spawn(move || {
    let _ = std::panic::catch_unwind(|| { if peer_version(&peer) > 0 { nudge(&peer); } });
    PROBING.lock().unwrap_or_else(|e| e.into_inner()).retain(|x| x != &peer);
  });
}

/// Store one of my rows and deliver it in the background.
pub fn post_row(peer: &str, row: &DataObject) {
  append(peer, row);
  let p = peer.to_string();
  std::thread::spawn(move || deliver(&p));
}

/// Tell open pages that a conversation changed. The event names the peer only;
/// the page re-reads through the gated history command.
pub fn nudge(peer: &str) {
  let mut d = DataObject::new();
  d.put_string("peer", peer);
  fire_event("peerchat", "MESSAGE", d);
}

static VERSIONS: Mutex<Vec<(String, i64)>> = Mutex::new(Vec::new());

/// The peer's Peerchat version: 2 when it has the inbox door, 1 for an older
/// Peerchat (it answers "Unknown command"), 0 when it could not be asked
/// (offline). Remembered until the peer next connects.
pub fn peer_version(peer: &str) -> i64 {
  if let Some(v) = VERSIONS.lock().unwrap_or_else(|e| e.into_inner()).iter().find(|x| x.0 == peer) { return v.1; }
  let r = crate::api::peer::service::exec(peer.to_string(), "peerchat".to_string(), "version".to_string(), DataObject::new());
  let ok = r.try_get_string("status").unwrap_or_default() == "ok";
  let v = if ok {
    if r.has("data") && r.get_property("data").is_int() { r.get_int("data") }
    else if r.has("msg") && r.get_property("msg").is_int() { r.get_int("msg") } else { 2 }
  }
  else if r.try_get_string("msg").unwrap_or_default().starts_with("Unknown command") { 1 }
  else { 0 };
  if v > 0 { VERSIONS.lock().unwrap_or_else(|e| e.into_inner()).push((peer.to_string(), v)); }
  v
}
/// The version if already known, without asking the peer.
pub fn known_version(peer: &str) -> i64 {
  VERSIONS.lock().unwrap_or_else(|e| e.into_inner()).iter().find(|x| x.0 == peer).map(|x| x.1).unwrap_or(0)
}
pub fn forget_version(peer: &str) {
  VERSIONS.lock().unwrap_or_else(|e| e.into_inner()).retain(|x| x.0 != peer);
}

/// Deliver my unacknowledged rows to the peer, oldest first, stopping at the
/// first failure so order holds. Messages go to a version 2 peer through its
/// inbox (with formatting and replies) and to an older one through receive
/// (plain text). Events (edit, delete, reaction) need version 2: for an older
/// peer they wait, without holding up messages, until it updates. One
/// delivery run per peer at a time; whatever is left stays pending until the
/// next send or the peer's next CONNECT.
pub fn deliver(peer: &str) {
  {
    let mut busy = BUSY.lock().unwrap_or_else(|e| e.into_inner());
    if busy.iter().any(|p| p == peer) { return; }
    busy.push(peer.to_string());
  }
  let run = std::panic::catch_unwind(|| {
    let mut done: HashSet<String> = HashSet::new();
    loop {
      let all = rows(peer);
      let acked: HashSet<String> = all.iter().filter_map(|r| r.try_get_string("ack").ok()).collect();
      let pending: Vec<DataObject> = all.into_iter()
        .filter(|r| r.try_get_boolean("me").unwrap_or(false) && !r.has("ack") && !r.try_get_boolean("local").unwrap_or(false))
        .filter(|r| { let id = r.get_string("id"); !acked.contains(&id) && !done.contains(&id) })
        .collect();
      if pending.is_empty() { break; }
      let v = peer_version(peer);
      if v == 0 { break; }
      let mut failed = false;
      for m in pending {
        let mid = m.get_string("id");
        let ev = m.try_get_string("ev").unwrap_or_default();
        if !ev.is_empty() && v < 2 { done.insert(mid); continue; }
        let r = if v >= 2 {
          let mut item = m.clone();
          item.remove_property("me");
          item.remove_property("id");
          let mut p = DataObject::new();
          p.put_string("id", &mid);
          p.put_object("item", item);
          crate::api::peer::service::exec(peer.to_string(), "peerchat".to_string(), "inbox".to_string(), p)
        } else {
          let mut p = DataObject::new();
          p.put_string("id", &mid);
          p.put_string("text", &m.get_string("text"));
          p.put_int("time", m.get_int("time"));
          crate::api::peer::service::exec(peer.to_string(), "peerchat".to_string(), "receive".to_string(), p)
        };
        let ok = r.try_get_string("status").unwrap_or_default() == "ok"
          && r.try_get_string("msg").unwrap_or_default() == "OK";
        if !ok {
          // An inbox that vanished (the peer went back to an older Peerchat): ask again next time.
          if r.try_get_string("msg").unwrap_or_default().starts_with("Unknown command") { forget_version(peer); }
          failed = true; break;
        }
        let mut ack = DataObject::new();
        ack.put_string("ack", &mid);
        ack.put_int("time", time());
        append(peer, &ack);
        done.insert(mid);
        nudge(peer);
      }
      if failed { break; }
    }
  });
  BUSY.lock().unwrap_or_else(|e| e.into_inner()).retain(|p| p != peer);
  if run.is_err() { eprintln!("peerchat: delivery to {} failed", peer); }
}

#[allow(dead_code)]
fn _end() {