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
  let now = time();
  let find = |out: &Vec<DataObject>, me: bool, id: &str| out.iter().position(|m| m.get_boolean("me") == me && m.get_string("id") == id);
  for r in rows.into_iter() {
    if r.has("ack") { continue; }
    let me = r.try_get_boolean("me").unwrap_or(false);
    let ev = r.try_get_string("ev").unwrap_or_default();
    if ev == "ttl" || ev == "clear" {
      // a line in the chat: who set the timer, who cleared the history
      let mut m = DataObject::new();
      m.put_string("id", &r.get_string("id")); m.put_boolean("me", me); m.put_string("sys", &ev);
      m.put_string("text", ""); m.put_int("time", r.try_get_int("time").unwrap_or(0));
      m.put_int("ttl", r.try_get_int("ttl").unwrap_or(0));
      m.put_boolean("sent", !me || acked.contains(&r.get_string("id")));
      out.push(m);
      continue;
    }
    if ev.is_empty() {
      if !r.has("id") || !r.has("text") { continue; }
      if expired(&r, now) { continue; }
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
      if m.has("file") && m.get_property("file").is_object() {
        let f = m.get_object("file");
        m.put_boolean("have", media_path(peer, &f.get_string("fid")).map(|p| p.is_file()).unwrap_or(false));
      }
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
    else if ev == "del" {
      let m = out.remove(k);
      // a deleted message takes its file with it
      if m.has("file") { if let Some(p) = media_path(peer, &m.get_object("file").get_string("fid")) { let _ = std::fs::remove_file(p); } }
    }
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

/// Disappearing messages: a message carries ttl (seconds) when the chat's
/// timer was on as it was sent; it is gone ttl after it reached this device.
pub fn valid_ttl(t: i64) -> bool { t == 0 || (60..=31_536_000).contains(&t) }
pub fn expired(r: &DataObject, now: i64) -> bool {
  let t = r.try_get_int("ttl").unwrap_or(0);
  t > 0 && r.try_get_int("time").unwrap_or(0) + t * 1000 <= now
}

static PURGED: Mutex<Vec<(String, i64)>> = Mutex::new(Vec::new());
/// Remove expired messages from the chat file for good (and their files),
/// at most once a minute per chat. The file is rewritten beside itself and
/// renamed into place.
pub fn purge(peer: &str) {
  let now = time();
  {
    let mut p = PURGED.lock().unwrap_or_else(|e| e.into_inner());
    if p.iter().any(|x| x.0 == peer && now - x.1 < 60_000) { return; }
    p.retain(|x| x.0 != peer);
    p.push((peer.to_string(), now));
  }
  let all = rows(peer);
  if !all.iter().any(|r| expired(r, now)) { return; }
  let _g = FILES.lock().unwrap_or_else(|e| e.into_inner());
  let gone: HashSet<String> = all.iter().filter(|r| expired(r, now)).map(|r| r.get_string("id")).collect();
  let mut keep = String::new();
  for r in all.iter() {
    if expired(r, now) {
      if r.has("file") { if let Some(p) = media_path(peer, &r.get_object("file").get_string("fid")) { let _ = std::fs::remove_file(p); } }
      continue;
    }
    // receipts and events about a message that is gone go with it
    if let Ok(t) = r.try_get_string("target") { if gone.contains(&t) { continue; } }
    if let Ok(a) = r.try_get_string("ack") { if gone.contains(&a) { continue; } }
    keep.push_str(&r.to_string()); keep.push('\n');
  }
  let p = path(peer);
  let tmp = p.with_extension("jsonl.tmp");
  if std::fs::write(&tmp, keep).is_ok() { let _ = std::fs::rename(&tmp, &p); }
}

/// Clear one conversation on this device: every message, event and file.
pub fn wipe(peer: &str) {
  {
    let _g = FILES.lock().unwrap_or_else(|e| e.into_inner());
    let _ = std::fs::remove_file(path(peer));
    if valid(peer) { let _ = std::fs::remove_dir_all(runtime_dir().join("media").join(peer)); }
  }
  refresh_last(peer);
  let _g = FILES.lock().unwrap_or_else(|e| e.into_inner());
  let mut st = state();
  if st.has(peer) { let mut e = st.get_object(peer); e.put_int("unread", 0); st.put_object(peer, e); save_state(st); }
}

/// The message with this id, if it is still there: mine first, then theirs.
pub fn find_msg(peer: &str, id: &str) -> Option<DataObject> {
  let all: Vec<DataObject> = messages(peer).into_iter().filter(|m| !m.has("sys")).collect();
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
  let all: Vec<DataObject> = messages(peer).into_iter().filter(|m| !m.has("sys")).collect();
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
  let t = m.get_string("text");
  if !m.has("file") || !m.get_property("file").is_object() { return t; }
  let f = m.get_object("file");
  let label = match f.get_string("kind").as_str() {
    "photo" => "📷 Photo".to_string(),
    "video" => "🎬 Video".to_string(),
    "voice" => "🎤 Voice message".to_string(),
    "round" => "⏺ Video message".to_string(),
    "bg" => "🖼 Chat background".to_string(),
    "sticker" => "✨ Sticker".to_string(),
    _ => format!("📄 {}", f.get_string("name")),
  };
  if t.is_empty() { label } else { format!("{} · {}", label, t) }
}

// ---- files (version 2): bytes live in runtime/peerchat/media/<peer>/<fid>;
// a message carries only {fid, name, size, type, kind, w?, h?, dur?, wave?}.
// The receiving side pulls the bytes over a peer stream, apart from the text
// queue, so text never waits for a file. ----

pub const MAX_FILE: i64 = 2 * 1024 * 1024 * 1024;

fn runtime_dir() -> PathBuf { DataStore::new().root.parent().unwrap().join("runtime").join("peerchat") }

pub fn valid_fid(fid: &str) -> bool {
  !fid.is_empty() && fid.len() <= 64 && fid.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}
pub fn media_path(peer: &str, fid: &str) -> Option<PathBuf> {
  if !valid(peer) || !valid_fid(fid) { return None; }
  Some(runtime_dir().join("media").join(peer).join(format!("{}.bin", fid)))
}
/// Where an upload from the page collects, chunk by chunk, before it becomes a message.
pub fn upload_path(uid: &str) -> Option<PathBuf> {
  if !valid_fid(uid) || uid.len() < 8 { return None; }
  Some(runtime_dir().join("tmp").join(format!("{}.part", uid)))
}
/// Stickers: this device's own collection, runtime/peerchat/stickers/<sid>,
/// listed in stickers.json there. Sending one copies it into the chat's media.
pub const STICKER_TYPES: [&str; 4] = ["image/png", "image/webp", "image/gif", "image/jpeg"];
pub const MAX_STICKER: i64 = 1024 * 1024;
pub fn sticker_dir() -> PathBuf { runtime_dir().join("stickers") }
pub fn sticker_list() -> Vec<DataObject> {
  let mut out = Vec::new();
  if let Ok(s) = std::fs::read_to_string(sticker_dir().join("stickers.json")) {
    if let Ok(a) = std::panic::catch_unwind(|| DataArray::from_string(&s)) { for x in a.objects() { if x.is_object() { out.push(x.object()); } } }
  }
  out
}
pub fn save_stickers(list: &Vec<DataObject>) {
  let mut a = DataArray::new();
  for x in list { a.push_object(x.clone()); }
  let _ = std::fs::create_dir_all(sticker_dir());
  let p = sticker_dir().join("stickers.json");
  let tmp = p.with_extension("json.tmp");
  if std::fs::write(&tmp, a.to_string()).is_ok() { let _ = std::fs::rename(&tmp, &p); }
}
pub fn bg_path(peer: &str) -> Option<PathBuf> {
  if !valid(peer) { return None; }
  Some(runtime_dir().join("bg").join(peer))
}

/// A file descriptor from a page or a peer, cleaned: a display name with no
/// path in it, a size, a MIME type and what the file is for. None if unusable.
pub fn clean_file(f: &DataObject) -> Option<DataObject> {
  let fid = f.try_get_string("fid").unwrap_or_default();
  if !valid_fid(&fid) { return None; }
  let raw = f.try_get_string("name").unwrap_or_default();
  let base = raw.rsplit(|c| c == '/' || c == '\\').next().unwrap_or("").trim().to_string();
  let name: String = base.chars().filter(|c| !c.is_control() && *c != ':').take(200).collect();
  let name = if name.is_empty() || name == "." || name == ".." { "file".to_string() } else { name };
  let size = f.try_get_int("size").unwrap_or(-1);
  if size < 0 || size > MAX_FILE { return None; }
  let ty = f.try_get_string("type").unwrap_or_default();
  let ty = if ty.len() <= 100 && ty.chars().all(|c| c.is_ascii_alphanumeric() || "/+-.;= ".contains(c)) && !ty.is_empty() { ty } else { "application/octet-stream".to_string() };
  let kind = f.try_get_string("kind").unwrap_or_default();
  let kind = if ["photo", "video", "file", "voice", "round", "bg", "sticker"].contains(&kind.as_str()) { kind } else { "file".to_string() };
  let mut o = DataObject::new();
  o.put_string("fid", &fid); o.put_string("name", &name); o.put_int("size", size);
  o.put_string("type", &ty); o.put_string("kind", &kind);
  for k in ["w", "h", "dur"] { if let Ok(v) = f.try_get_int(k) { if v >= 0 && v < 1_000_000_000 { o.put_int(k, v); } } }
  if let Ok(w) = f.try_get_string("wave") { if w.len() <= 200 && w.chars().all(|c| c.is_ascii_alphanumeric()) { o.put_string("wave", &w); } }
  Some(o)
}

/// A readable size, for text an older Peerchat shows.
pub fn human_size(n: i64) -> String {
  let n = n as f64;
  if n < 1024.0 { format!("{} B", n) } else if n < 1048576.0 { format!("{:.0} KB", n / 1024.0) }
  else if n < 1073741824.0 { format!("{:.1} MB", n / 1048576.0) } else { format!("{:.1} GB", n / 1073741824.0) }
}

// Downloads in progress: (peer, fid, bytes so far, total, state) - state is
// "going", "done" or an error text. The page polls transfers().
pub static TRANSFERS: Mutex<Vec<(String, String, i64, i64, String)>> = Mutex::new(Vec::new());
fn set_transfer(peer: &str, fid: &str, done: i64, total: i64, state: &str) {
  let mut t = TRANSFERS.lock().unwrap_or_else(|e| e.into_inner());
  t.retain(|x| !(x.0 == peer && x.1 == fid));
  t.push((peer.to_string(), fid.to_string(), done, total, state.to_string()));
  if t.len() > 200 { let n = t.len() - 200; t.drain(0..n); }
}
pub fn transfer_busy(peer: &str, fid: &str) -> bool {
  TRANSFERS.lock().unwrap_or_else(|e| e.into_inner()).iter().any(|x| x.0 == peer && x.1 == fid && x.4 == "going")
}

/// Pull one file from the peer over a peer stream, in the background. The
/// peer's pull opens the stream and writes the bytes; this side joins it,
/// writes to a .part file beside the target and renames it into place when
/// every byte has arrived. A stall of 30 s, a short or long stream, or a
/// refusal leaves no file and records the reason for the page.
pub fn download(peer: &str, fid: &str, size: i64) {
  let Some(target) = media_path(peer, fid) else { return };
  if target.is_file() || transfer_busy(peer, fid) { return; }
  set_transfer(peer, fid, 0, size, "going");
  let (peer, fid) = (peer.to_string(), fid.to_string());
  std::thread::spawn(move || {
    let run = std::panic::catch_unwind(|| -> Result<(), String> {
      let mut p = DataObject::new();
      p.put_string("fid", &fid);
      let r = crate::api::peer::service::exec(peer.clone(), "peerchat".to_string(), "pull".to_string(), p);
      if r.try_get_string("status").unwrap_or_default() != "ok" { return Err(r.try_get_string("msg").unwrap_or("the other device did not send it".to_string())); }
      let d = if r.has("data") && r.get_property("data").is_object() { r.get_object("data") } else { return Err("no stream".to_string()) };
      let sid = d.try_get_int("stream").map_err(|_| "no stream".to_string())?;
      let total = d.try_get_int("size").unwrap_or(size);
      if total != size { return Err("the file changed size".to_string()); }
      let src = crate::api::peer::service::get_stream(peer.clone(), sid);
      let _ = std::fs::create_dir_all(target.parent().unwrap());
      let part = target.with_extension("part");
      let mut f = std::fs::File::create(&part).map_err(|e| e.to_string())?;
      let mut got: i64 = 0;
      let mut starved = 0;
      let mut last = 0;
      let mut fail = String::new();
      while got < total {
        if !src.is_read_open() { break; }
        let chunk = src.read(0x10000);
        if chunk.is_empty() {
          if !src.is_write_open() && src.current_len() == 0 { break; }
          starved += 1;
          if starved > 3000 { fail = "the transfer stalled".to_string(); break; }
          std::thread::sleep(std::time::Duration::from_millis(10));
          continue;
        }
        starved = 0;
        got += chunk.len() as i64;
        if let Err(e) = f.write_all(&chunk) { fail = e.to_string(); break; }
        if got - last > 256 * 1024 { last = got; set_transfer(&peer, &fid, got, total, "going"); }
      }
      if src.is_read_open() { src.close_read(); }
      drop(f);
      if fail.is_empty() && got != total { fail = format!("received {} of {} bytes", got, total); }
      if !fail.is_empty() { let _ = std::fs::remove_file(&part); return Err(fail); }
      std::fs::rename(&part, &target).map_err(|e| e.to_string())?;
      Ok(())
    });
    let res = match run { Ok(r) => r, Err(_) => Err("the transfer failed".to_string()) };
    match res {
      Ok(()) => set_transfer(&peer, &fid, size, size, "done"),
      Err(e) => set_transfer(&peer, &fid, 0, size, &e),
    }
    nudge(&peer);
  });
}

// ---- a minimal ZIP writer (stored, no compression: media is compressed
// already), so export needs no outside tool on any OS. ----
fn crc32(crc: u32, data: &[u8]) -> u32 {
  let mut c = !crc;
  for &b in data {
    c ^= b as u32;
    for _ in 0..8 { c = if c & 1 != 0 { 0xEDB88320 ^ (c >> 1) } else { c >> 1 }; }
  }
  !c
}
/// Write a zip of (name in zip, file on disk or bytes) to dest. Refuses
/// anything past the plain zip limits (4 GB, 65535 entries).
pub fn write_zip(dest: &std::path::Path, entries: Vec<(String, Result<PathBuf, Vec<u8>>)>) -> Result<i64, String> {
  use std::io::Read;
  if entries.len() > 65535 { return Err("too many files".to_string()); }
  let mut out = std::fs::File::create(dest).map_err(|e| e.to_string())?;
  let mut central: Vec<u8> = Vec::new();
  let mut off: u64 = 0;
  for (name, src) in entries.iter() {
    let data: Vec<u8> = match src {
      Ok(p) => { let mut v = Vec::new(); std::fs::File::open(p).and_then(|mut f| f.read_to_end(&mut v)).map_err(|e| e.to_string())?; v }
      Err(b) => b.clone(),
    };
    if off + data.len() as u64 > 0xFFFF_FFF0 { return Err("the export is over 4 GB".to_string()); }
    let crc = crc32(0, &data);
    let n = name.as_bytes();
    let mut h: Vec<u8> = Vec::new();
    h.extend_from_slice(&0x04034b50u32.to_le_bytes());
    h.extend_from_slice(&20u16.to_le_bytes()); h.extend_from_slice(&0x0800u16.to_le_bytes()); // UTF-8 names
    h.extend_from_slice(&0u16.to_le_bytes()); h.extend_from_slice(&0u16.to_le_bytes()); h.extend_from_slice(&0x21u16.to_le_bytes());
    h.extend_from_slice(&crc.to_le_bytes());
    h.extend_from_slice(&(data.len() as u32).to_le_bytes()); h.extend_from_slice(&(data.len() as u32).to_le_bytes());
    h.extend_from_slice(&(n.len() as u16).to_le_bytes()); h.extend_from_slice(&0u16.to_le_bytes());
    h.extend_from_slice(n);
    out.write_all(&h).map_err(|e| e.to_string())?;
    out.write_all(&data).map_err(|e| e.to_string())?;
    let mut c: Vec<u8> = Vec::new();
    c.extend_from_slice(&0x02014b50u32.to_le_bytes());
    c.extend_from_slice(&20u16.to_le_bytes()); c.extend_from_slice(&20u16.to_le_bytes()); c.extend_from_slice(&0x0800u16.to_le_bytes());
    c.extend_from_slice(&0u16.to_le_bytes()); c.extend_from_slice(&0u16.to_le_bytes()); c.extend_from_slice(&0x21u16.to_le_bytes());
    c.extend_from_slice(&crc.to_le_bytes());
    c.extend_from_slice(&(data.len() as u32).to_le_bytes()); c.extend_from_slice(&(data.len() as u32).to_le_bytes());
    c.extend_from_slice(&(n.len() as u16).to_le_bytes());
    c.extend_from_slice(&[0u8; 12]);
    c.extend_from_slice(&(off as u32).to_le_bytes());
    c.extend_from_slice(n);
    central.extend_from_slice(&c);
    off += (h.len() + data.len()) as u64;
  }
  let mut e: Vec<u8> = Vec::new();
  e.extend_from_slice(&0x06054b50u32.to_le_bytes());
  e.extend_from_slice(&[0u8; 4]);
  e.extend_from_slice(&(entries.len() as u16).to_le_bytes()); e.extend_from_slice(&(entries.len() as u16).to_le_bytes());
  e.extend_from_slice(&(central.len() as u32).to_le_bytes()); e.extend_from_slice(&(off as u32).to_le_bytes());
  e.extend_from_slice(&0u16.to_le_bytes());
  out.write_all(&central).map_err(|e| e.to_string())?;
  out.write_all(&e).map_err(|e| e.to_string())?;
  Ok((off as usize + central.len() + e.len()) as i64)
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
  o.put_int("ttl", e.try_get_int("ttl").unwrap_or(0));
  o
}

/// Merge the given settings into one chat's entry. Unknown keys are ignored.
pub fn set_prefs(peer: &str, s: &DataObject) -> DataObject {
  {
    let _g = FILES.lock().unwrap_or_else(|e| e.into_inner());
    let mut st = state();
    let mut e = if st.has(peer) { st.get_object(peer) } else { DataObject::new() };
    if let Ok(m) = s.try_get_int("mute") { e.put_int("mute", if m < -1 { 0 } else { m }); }
    if let Ok(t) = s.try_get_int("ttl") { if valid_ttl(t) { e.put_int("ttl", t); } }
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
  if row.has("text") && !row.has("ev") {
    let t = prefs(peer).get_int("ttl");
    // a DataObject clone is the same object: this sets ttl on the row itself
    if t > 0 { let mut r = row.clone(); r.put_int("ttl", t); }
  }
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
          let mut text = m.get_string("text");
          if m.has("file") && m.get_property("file").is_object() {
            let f = m.get_object("file");
            let note = if f.get_string("kind") == "sticker" { "[A sticker. Update Peerchat to see it.]".to_string() }
              else { format!("[{} · {}. Update Peerchat to receive files.]", f.get_string("name"), human_size(f.get_int("size"))) };
            text = if text.is_empty() { note } else { format!("{}\n{}", note, text) };
          }
          let mut p = DataObject::new();
          p.put_string("id", &mid);
          p.put_string("text", &text);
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