let q = query.trim().to_lowercase();
if q.chars().count() < 2 { return DataArray::new(); }
let mut hits: Vec<DataObject> = Vec::new();
for peer in chat_peers() {
  for m in messages(&peer) {
    if m.has("sys") { continue; }
    let text = m.get_string("text");
    let fname = if m.has("file") { m.get_object("file").get_string("name") } else { String::new() };
    if !text.to_lowercase().contains(&q) && !fname.to_lowercase().contains(&q) { continue; }
    let mut h = DataObject::new();
    h.put_string("peer", &peer);
    h.put_string("id", &m.get_string("id"));
    h.put_boolean("me", m.get_boolean("me"));
    h.put_string("text", &text);
    h.put_int("time", m.get_int("time"));
    if m.has("file") { h.put_object("file", m.get_object("file")); }
    hits.push(h);
  }
}
hits.sort_by(|a, b| b.get_int("time").cmp(&a.get_int("time")));
let mut out = DataArray::new();
for h in hits.into_iter().take(200) { out.push_object(h); }
out
