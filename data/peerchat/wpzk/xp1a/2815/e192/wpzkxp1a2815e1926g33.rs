if !valid(&peer) { panic!("not a peer id"); }
let dest = bg_path(&peer).unwrap();
let _ = std::fs::create_dir_all(dest.parent().unwrap());
let src = if from == "message" {
  let Some(m) = find_msg(&peer, &uid) else { panic!("no such message") };
  if !m.has("file") { panic!("that message has no picture"); }
  media_path(&peer, &m.get_object("file").get_string("fid")).unwrap()
} else {
  upload_path(&uid).unwrap_or_else(|| panic!("bad upload id"))
};
if !src.is_file() { panic!("the picture is not on this device"); }
if std::fs::metadata(&src).map(|m| m.len()).unwrap_or(0) > 20 * 1024 * 1024 { panic!("pictures for backgrounds are limited to 20 MB"); }
std::fs::copy(&src, &dest).expect("cannot store the background");
if from != "message" { let _ = std::fs::remove_file(&src); }
let mut s = DataObject::new();
s.put_string("bg", "photo");
set_prefs(&peer, &s)
