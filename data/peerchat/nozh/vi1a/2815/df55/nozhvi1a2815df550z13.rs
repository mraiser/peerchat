if !valid(&peer) { panic!("not a peer id"); }
if text.len() > MAX_TEXT { panic!("caption too long"); }
let Some(up) = upload_path(&uid) else { panic!("bad upload id") };
let size = std::fs::metadata(&up).map(|m| m.len() as i64).unwrap_or(-1);
let id = new_id();
let mut f = file.deep_copy();
f.put_string("fid", &id.replace('-', ""));
let Some(f) = clean_file(&f) else { panic!("bad file description") };
if size < 0 || size != f.get_int("size") { panic!("the upload is incomplete"); }
let dest = media_path(&peer, &f.get_string("fid")).unwrap();
let _ = std::fs::create_dir_all(dest.parent().unwrap());
if std::fs::rename(&up, &dest).is_err() {
  std::fs::copy(&up, &dest).expect("cannot store the file");
  let _ = std::fs::remove_file(&up);
}
let now = time();
let mut row = DataObject::new();
row.put_string("id", &id);
row.put_boolean("me", true);
row.put_string("text", &text);
row.put_int("time", now);
row.put_object("file", f);
let e = clean_ents(&text, &ents);
if e.len() > 0 { row.put_array("ents", e); }
if !reply.is_empty() {
  if let Some(m) = find_msg(&peer, &reply) { row.put_string("reply", &reply); row.put_boolean("rme", m.get_boolean("me")); }
}
post_row(&peer, &row);
touch(&peer, &preview(&row), now, 0);
messages(&peer).into_iter().rev().find(|m| m.get_boolean("me") && m.get_string("id") == id).unwrap_or(row)
