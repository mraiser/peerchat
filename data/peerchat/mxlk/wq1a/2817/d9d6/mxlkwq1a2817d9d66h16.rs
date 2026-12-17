if !valid(&peer) { panic!("not a peer id"); }
if !valid_fid(&sid) { panic!("bad sticker id"); }
let Some(s) = sticker_list().into_iter().find(|s| s.try_get_string("sid").unwrap_or_default() == sid) else { panic!("no such sticker") };
let src = sticker_dir().join(&sid);
let id = new_id();
let fid = id.replace('-', "");
let dest = media_path(&peer, &fid).unwrap();
let _ = std::fs::create_dir_all(dest.parent().unwrap());
std::fs::copy(&src, &dest).expect("cannot copy the sticker");
let ty = s.get_string("type");
let ext = ty.trim_start_matches("image/").replace("jpeg", "jpg");
let mut f = DataObject::new();
f.put_string("fid", &fid); f.put_string("name", &format!("sticker.{}", ext));
f.put_int("size", std::fs::metadata(&dest).map(|m| m.len() as i64).unwrap_or(0));
f.put_string("type", &ty); f.put_string("kind", "sticker");
f.put_int("w", s.try_get_int("w").unwrap_or(512)); f.put_int("h", s.try_get_int("h").unwrap_or(512));
let now = time();
let mut row = DataObject::new();
row.put_string("id", &id);
row.put_boolean("me", true);
row.put_string("text", "");
row.put_int("time", now);
row.put_object("file", f);
if !reply.is_empty() {
  if let Some(m) = find_msg(&peer, &reply) { row.put_string("reply", &reply); row.put_boolean("rme", m.get_boolean("me")); }
}
post_row(&peer, &row);
touch(&peer, &preview(&row), now, 0);
messages(&peer).into_iter().rev().find(|m| m.get_boolean("me") && m.get_string("id") == id).unwrap_or(row)
