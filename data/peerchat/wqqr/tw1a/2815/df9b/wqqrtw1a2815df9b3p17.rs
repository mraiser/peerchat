let peer = nn_session.try_get_string("username").unwrap_or_default();
if !valid(&peer) { panic!("peerchat pull is for peer connections only"); }
let Some(path) = media_path(&peer, &fid) else { panic!("bad file id") };
if !path.is_file() { panic!("that file is not on this device any more"); }
let size = std::fs::metadata(&path).map(|m| m.len() as i64).unwrap_or(0);
let sid = crate::api::peer::service::new_stream(peer.clone());
if sid == -1 { panic!("no live route to the peer"); }
let p2 = peer.clone();
std::thread::spawn(move || {
  let _ = std::panic::catch_unwind(|| {
    if let Ok(mut f) = std::fs::File::open(&path) {
      let mut buf = vec![0u8; 16000];
      loop {
        let n = match f.read(&mut buf) { Ok(n) => n, Err(_) => break };
        if n == 0 { break; }
        if !crate::api::peer::service::stream_write(p2.clone(), sid, DataBytes::from_bytes(&buf[..n].to_vec())) { break; }
      }
    }
  });
  let _ = std::panic::catch_unwind(|| { crate::api::peer::service::close_stream(p2.clone(), sid, true); });
});
let mut o = DataObject::new();
o.put_int("stream", sid);
o.put_int("size", size);
o
