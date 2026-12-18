if !valid_fid(&sid) { return false; }
let mut list = sticker_list();
let n = list.len();
list.retain(|s| s.try_get_string("sid").unwrap_or_default() != sid);
if list.len() == n { return false; }
save_stickers(&list);
let _ = std::fs::remove_file(sticker_dir().join(&sid));
true
