if !valid(&peer) { panic!("not a peer id"); }
let Some(m) = find_msg(&peer, &id) else { panic!("no such message") };
if !m.has("file") { panic!("that message has no file"); }
let f = m.get_object("file");
download(&peer, &f.get_string("fid"), f.get_int("size"));
"OK".to_string()
