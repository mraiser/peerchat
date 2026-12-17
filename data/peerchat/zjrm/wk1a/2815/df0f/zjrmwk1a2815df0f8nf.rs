let Some(p) = upload_path(&uid) else { panic!("bad upload id") };
let have = if offset == 0 { 0 } else { std::fs::metadata(&p).map(|m| m.len() as i64).unwrap_or(-1) };
if have != offset { panic!("expected offset {}", have.max(0)); }
let data = std::fs::read(&chunk).expect("the chunk did not arrive");
if offset + data.len() as i64 > MAX_FILE { panic!("file too large"); }
let _ = std::fs::create_dir_all(p.parent().unwrap());
let mut f = if offset == 0 { std::fs::File::create(&p) } else { std::fs::OpenOptions::new().append(true).open(&p) }.expect("cannot write the upload");
f.write_all(&data).expect("cannot write the upload");
let mut o = DataObject::new();
o.put_int("size", offset + data.len() as i64);
o
