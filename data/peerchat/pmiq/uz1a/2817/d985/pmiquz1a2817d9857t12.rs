let _ = v;
if !valid_fid(&sid) { return not_found(); }
let Some(s) = sticker_list().into_iter().find(|s| s.try_get_string("sid").unwrap_or_default() == sid) else { return not_found() };
let path = sticker_dir().join(&sid);
if !path.is_file() { return not_found(); }
serve(&path, &s.get_string("type"), "sticker", false)
}

fn not_found() -> DataObject {
  let mut o = DataObject::new();
  o.put_boolean("nn_http", true); o.put_string("status", "ok"); o.put_int("code", 404); o.put_string("msg", "Not Found");
  o.put_string("body", "Not found"); o.put_string("mimetype", "text/plain; charset=utf-8");
  o
}
fn serve(path: &std::path::Path, mime: &str, name: &str, attach: bool) -> DataObject {
  let enc: String = name.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-._~".contains(&b) { (b as char).to_string() } else { format!("%{:02X}", b) }).collect();
  let mut h = DataObject::new();
  h.put_string("Content-Disposition", &format!("{}; filename*=UTF-8''{}", if attach { "attachment" } else { "inline" }, enc));
  h.put_string("Cache-Control", "private, max-age=86400");
  h.put_string("X-Content-Type-Options", "nosniff");
  let mut o = DataObject::new();
  o.put_boolean("nn_http", true); o.put_string("status", "ok");
  o.put_string("file", &path.to_string_lossy());
  o.put_string("mimetype", mime);
  o.put_object("headers", h);
  o
}
#[allow(dead_code)]
fn _end2() -> DataObject {
not_found()
