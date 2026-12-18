if !STICKER_TYPES.contains(&mime.as_str()) { panic!("stickers are PNG, WebP, GIF or JPEG pictures"); }
let Some(up) = upload_path(&uid) else { panic!("bad upload id") };
let size = std::fs::metadata(&up).map(|m| m.len() as i64).unwrap_or(-1);
if size <= 0 { panic!("the upload is missing"); }
if size > MAX_STICKER { let _ = std::fs::remove_file(&up); panic!("a sticker is 1 MB at most"); }
let mut list = sticker_list();
if list.len() >= 200 { panic!("200 stickers is the most; remove some first"); }
let sid = new_id().replace('-', "");
let _ = std::fs::create_dir_all(sticker_dir());
let dest = sticker_dir().join(&sid);
if std::fs::rename(&up, &dest).is_err() { std::fs::copy(&up, &dest).expect("cannot store the sticker"); let _ = std::fs::remove_file(&up); }
let mut s = DataObject::new();
s.put_string("sid", &sid); s.put_string("type", &mime);
s.put_int("w", w.clamp(1, 4096)); s.put_int("h", h.clamp(1, 4096));
s.put_int("size", size); s.put_int("time", time());
list.insert(0, s.clone());
save_stickers(&list);
s
