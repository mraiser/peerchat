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
  if text.trim().is_empty() || text.len() > MAX_TEXT { panic!("bad message"); }
  row.put_string("text", &text);
  ents(&mut row);
  let reply = item.try_get_string("reply").unwrap_or_default();
  if !reply.is_empty() && reply.len() <= 64 {
    row.put_string("reply", &reply);
    // rme is from the sender's side: their own message is not mine.
    row.put_boolean("rme", !item.try_get_boolean("rme").unwrap_or(false));
  }
  append(&peer, &row);
  touch(&peer, &text, now, 1);
  nudge(&peer);
  alert(&peer, &text);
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
