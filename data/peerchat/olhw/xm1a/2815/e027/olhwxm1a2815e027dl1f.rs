let mut out = DataArray::new();
for t in TRANSFERS.lock().unwrap_or_else(|e| e.into_inner()).iter() {
  let mut o = DataObject::new();
  o.put_string("peer", &t.0); o.put_string("fid", &t.1); o.put_int("done", t.2); o.put_int("total", t.3); o.put_string("state", &t.4);
  out.push_object(o);
}
out
