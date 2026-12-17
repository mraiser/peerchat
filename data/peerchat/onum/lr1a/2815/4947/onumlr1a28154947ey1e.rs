if !valid(&peer) { panic!("not a peer id"); }
if text.trim().is_empty() { panic!("empty message"); }
if text.len() > MAX_TEXT { panic!("message too long"); }

let now = time();
let id = new_id();
let mut row = DataObject::new();
row.put_string("id", &id);
row.put_boolean("me", true);
row.put_string("text", &text);
row.put_int("time", now);
let e = clean_ents(&text, &ents);
if e.len() > 0 { row.put_array("ents", e); }
if !reply.is_empty() {
  if let Some(m) = find_msg(&peer, &reply) {
    row.put_string("reply", &reply);
    row.put_boolean("rme", m.get_boolean("me"));
  }
}
post_row(&peer, &row);
touch(&peer, &text, now, 0);
messages(&peer).into_iter().rev().find(|m| m.get_boolean("me") && m.get_string("id") == id).unwrap_or(row)
