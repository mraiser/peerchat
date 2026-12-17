if !valid(&peer) { panic!("not a peer id"); }
let mut n = 0;
for x in ids.objects().into_iter().take(500) {
  if !x.is_string() { continue; }
  let id = x.string();
  let Some(m) = find_msg(&peer, &id) else { continue };
  let mut row = DataObject::new();
  row.put_string("id", &new_id());
  row.put_boolean("me", true);
  row.put_string("ev", "del");
  row.put_string("target", &id);
  row.put_boolean("tme", m.get_boolean("me"));
  row.put_int("time", time());
  if everyone { post_row(&peer, &row); } else { row.put_boolean("local", true); append(&peer, &row); }
  n += 1;
}
if n > 0 { refresh_last(&peer); }
n
