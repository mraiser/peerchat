if !valid(&peer) { panic!("not a peer id"); }
let name = crate::api::peer::peer::peers().objects().into_iter().map(|p| p.object())
  .find(|p| p.try_get_string("id").unwrap_or_default() == peer)
  .and_then(|p| p.try_get_string("name").ok()).unwrap_or(peer.clone());
// civil date from epoch ms (no date library needed)
let stamp = |ms: i64| -> String {
  let s = ms / 1000 + tz * 60;
  let (days, secs) = (s.div_euclid(86400), s.rem_euclid(86400));
  let z = days + 719468; let era = z.div_euclid(146097); let doe = z - era * 146097;
  let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
  let doy = doe - (365 * yoe + yoe / 4 - yoe / 100); let mp = (5 * doy + 2) / 153;
  let d = doy - (153 * mp + 2) / 5 + 1; let m = if mp < 10 { mp + 3 } else { mp - 9 };
  let y = yoe + era * 400 + if m <= 2 { 1 } else { 0 };
  format!("{:04}-{:02}-{:02} {:02}:{:02}", y, m, d, secs / 3600, (secs % 3600) / 60)
};
let mut lines = vec![format!("Peerchat: chat with {}", name), String::new()];
let mut entries: Vec<(String, Result<std::path::PathBuf, Vec<u8>>)> = Vec::new();
let mut n = 0;
for m in messages(&peer) {
  if m.has("sys") { continue; }
  let who = if m.get_boolean("me") { "You".to_string() } else { name.clone() };
  let mut text = m.get_string("text");
  if m.has("file") {
    let f = m.get_object("file");
    let p = media_path(&peer, &f.get_string("fid")).unwrap();
    let note = if p.is_file() {
      n += 1;
      let safe: String = f.get_string("name").chars().map(|c| if "/\\:*?\"<>|".contains(c) || c.is_control() { '_' } else { c }).collect();
      let zn = format!("media/{:03}-{}", n, safe);
      entries.push((zn.clone(), Ok(p)));
      format!("[file: {}]", zn)
    } else { format!("[file not on this device: {}]", f.get_string("name")) };
    text = if text.is_empty() { note } else { format!("{} {}", note, text) };
  }
  lines.push(format!("[{}] {}: {}", stamp(m.get_int("time")), who, text.replace('\n', "\n    ")));
}
entries.insert(0, ("chat.txt".to_string(), Err((lines.join("\n") + "\n").into_bytes())));
let dir = flowlang::datastore::DataStore::new().root.parent().unwrap().join("runtime").join("peerchat").join("exports");
let _ = std::fs::create_dir_all(&dir);
let dest = dir.join(format!("{}.zip", peer));
let size = write_zip(&dest, entries).unwrap_or_else(|e| panic!("{}", e));
let mut o = DataObject::new();
o.put_int("size", size);
o.put_int("files", n);
o
