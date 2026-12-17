if !valid(&peer) { panic!("not a peer id"); }
if emoji.len() > 64 || emoji.chars().any(|c| c.is_whitespace() || c.is_control()) { panic!("not an emoji"); }
let Some(m) = find_msg(&peer, &id) else { panic!("no such message") };
let mut row = DataObject::new();
row.put_string("id", &new_id());
row.put_boolean("me", true);
row.put_string("ev", "react");
row.put_string("target", &id);
row.put_boolean("tme", m.get_boolean("me"));
row.put_string("emoji", &emoji);
row.put_int("time", time());
post_row(&peer, &row);
find_msg(&peer, &id).unwrap_or(m)
