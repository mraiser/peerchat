if !valid(&peer) { panic!("not a peer id"); }
let mut out = DataArray::new();
for m in messages(&peer) { out.push_object(m); }
out
