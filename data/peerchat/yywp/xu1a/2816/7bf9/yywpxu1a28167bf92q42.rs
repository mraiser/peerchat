if !valid(&peer) { panic!("not a peer id"); }
wipe(&peer);
if everyone {
  let mut row = DataObject::new();
  row.put_string("id", &new_id());
  row.put_boolean("me", true);
  row.put_string("ev", "clear");
  row.put_int("time", time());
  post_row(&peer, &row);
}
nudge(&peer);
"OK".to_string()
