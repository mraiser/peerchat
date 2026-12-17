if !valid(&peer) { return not_found(); }
let Some(path) = media_path(&peer, &fid) else { return not_found() };
if !path.is_file() { return not_found(); }
let f = messages(&peer).into_iter().filter(|m| m.has("file")).map(|m| m.get_object("file")).find(|f| f.get_string("fid") == fid);
let Some(f) = f else { return not_found() };
// Only images, audio and video show inline; anything else is a download, so
// no file can run as a page of this device.
let ty = f.get_string("type");
let inline_ok = ty.starts_with("image/") && !ty.contains("svg") || ty.starts_with("audio/") || ty.starts_with("video/");
serve(&path, if inline_ok || dl == "1" { &ty } else { "application/octet-stream" }, &f.get_string("name"), dl == "1" || !inline_ok)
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
