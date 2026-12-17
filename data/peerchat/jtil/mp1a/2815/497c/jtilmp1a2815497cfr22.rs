if !valid(&peer) { panic!("not a peer id"); }
if text.trim().is_empty() { panic!("empty message"); }
if text.len() > MAX_TEXT { panic!("message too long"); }
match find_msg(&peer, &id) {
  Some(m) if m.get_boolean("me") => {}
  _ => panic!("only your own messages can be edited"),
}
let mut row = DataObject::new();
row.put_string("id", &new_id());
row.put_boolean("me", true);
row.put_string("ev", "edit");
row.put_string("target", &id);
row.put_boolean("tme", true);
row.put_string("text", &text);
let e = clean_ents(&text, &ents);
if e.len() > 0 { row.put_array("ents", e); }
row.put_int("time", time());
post_row(&peer, &row);
refresh_last(&peer);
messages(&peer).into_iter().find(|m| m.get_boolean("me") && m.get_string("id") == id).unwrap_or(DataObject::new())
