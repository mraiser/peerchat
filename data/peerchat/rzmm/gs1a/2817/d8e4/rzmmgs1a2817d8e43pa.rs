let mut out = DataArray::new();
for s in sticker_list() { out.push_object(s); }
out
