if !valid(&peer) { panic!("not a peer id"); }
let Some(m) = find_msg(&peer, &id) else { panic!("no such message") };
if !m.has("file") { panic!("that message has no file"); }
if let Some(p) = media_path(&peer, &m.get_object("file").get_string("fid")) { let _ = std::fs::remove_file(p); }
find_msg(&peer, &id).unwrap_or(m)
