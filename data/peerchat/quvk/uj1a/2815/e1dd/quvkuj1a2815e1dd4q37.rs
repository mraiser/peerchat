let _ = v;
if !valid(&peer) { return not_found(); }
let path = bg_path(&peer).unwrap();
if !path.is_file() { return not_found(); }
let mut o = serve(&path, "image/*", "background", false);
// sniff the real type from the first bytes
let head = std::fs::read(&path).map(|b| b.into_iter().take(12).collect::<Vec<u8>>()).unwrap_or_default();
let ty = if head.starts_with(&[0x89, b'P', b'N', b'G']) { "image/png" } else if head.starts_with(&[0xFF, 0xD8]) { "image/jpeg" }
  else if head.len() >= 12 && &head[0..4] == b"RIFF" && &head[8..12] == b"WEBP" { "image/webp" } else if head.starts_with(b"GIF8") { "image/gif" } else { "application/octet-stream" };
o.put_string("mimetype", ty);
o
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
