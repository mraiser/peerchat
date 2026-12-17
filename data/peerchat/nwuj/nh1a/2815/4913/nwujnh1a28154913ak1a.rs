let peer = nn_session.try_get_string("username").unwrap_or_default();
if !valid(&peer) { panic!("peerchat inbox is for peer connections only"); }
if id.is_empty() || id.len() > 64 { panic!("bad id"); }
if seen(&peer, &id) { return "OK".to_string(); }

let now = now_ms();
let ev = item.try_get_string("ev").unwrap_or_default();
let mut row = DataObject::new();
row.put_string("id", &id);
row.put_boolean("me", false);
row.put_int("time", now);
row.put_int("sent_time", item.try_get_int("time").unwrap_or(0));
let text = item.try_get_string("text").unwrap_or_default();
let ents = |row: &mut DataObject| {
  if item.has("ents") && item.get_property("ents").is_array() {
    let e = clean_ents(&text, &item.get_array("ents"));
    if e.len() > 0 { row.put_array("ents", e); }
  }
};

if ev.is_empty() {
  let file = if item.has("file") && item.get_property("file").is_object() { clean_file(&item.get_object("file")) } else { None };
  if (file.is_none() && text.trim().is_empty()) || text.len() > MAX_TEXT { panic!("bad message"); }
  row.put_string("text", &text);
  ents(&mut row);
  if let Some(f) = &file { row.put_object("file", f.clone()); }
  let t = item.try_get_int("ttl").unwrap_or(0);
  if t > 0 && valid_ttl(t) { row.put_int("ttl", t); }
  let reply = item.try_get_string("reply").unwrap_or_default();
  if !reply.is_empty() && reply.len() <= 64 {
    row.put_string("reply", &reply);
    // rme is from the sender's side: their own message is not mine.
    row.put_boolean("rme", !item.try_get_boolean("rme").unwrap_or(false));
  }
  append(&peer, &row);
  let label = preview(&row);
  touch(&peer, &label, now, 1);
  nudge(&peer);
  alert(&peer, &label);
  // Photos, voice and video messages up to 20 MB come down by themselves;
  // other files wait for a click.
  if let Some(f) = file {
    let k = f.get_string("kind");
    if ["photo", "voice", "round", "bg", "sticker"].contains(&k.as_str()) && f.get_int("size") <= 20 * 1024 * 1024 { download(&peer, &f.get_string("fid"), f.get_int("size")); }
  }
  return "OK".to_string();
}

if ev == "ttl" {
  let t = item.try_get_int("ttl").unwrap_or(-1);
  if !valid_ttl(t) { panic!("bad timer"); }
  row.put_string("ev", "ttl");
  row.put_int("ttl", t);
  append(&peer, &row);
  let mut s = DataObject::new(); s.put_int("ttl", t); set_prefs(&peer, &s);
  nudge(&peer);
  return "OK".to_string();
}
if ev == "clear" {
  // The peer cleared the chat and asked this device to clear its copy too.
  wipe(&peer);
  row.put_string("ev", "clear");
  append(&peer, &row);
  nudge(&peer);
  return "OK".to_string();
}
let target = item.try_get_string("target").unwrap_or_default();
if target.is_empty() || target.len() > 64 { panic!("bad target"); }
row.put_string("ev", &ev);
row.put_string("target", &target);
row.put_boolean("tme", !item.try_get_boolean("tme").unwrap_or(false));
match ev.as_str() {
  "edit" => {
    if text.trim().is_empty() || text.len() > MAX_TEXT { panic!("bad edit"); }
    row.put_string("text", &text);
    ents(&mut row);
  }
  "del" => {}
  "react" => {
    let e = item.try_get_string("emoji").unwrap_or_default();
    if e.len() > 64 || e.chars().any(|c| c.is_whitespace() || c.is_control()) { panic!("bad reaction"); }
    row.put_string("emoji", &e);
  }
  _ => panic!("unknown event"),
}
append(&peer, &row);
if ev != "react" { refresh_last(&peer); }
nudge(&peer);
"OK".to_string()
