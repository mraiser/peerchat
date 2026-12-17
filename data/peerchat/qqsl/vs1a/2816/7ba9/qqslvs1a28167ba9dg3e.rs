if !valid(&peer) { panic!("not a peer id"); }
if !valid_ttl(ttl) { panic!("the timer is 0 (off) or 60 seconds to a year"); }
let mut row = DataObject::new();
row.put_string("id", &new_id());
row.put_boolean("me", true);
row.put_string("ev", "ttl");
row.put_int("ttl", ttl);
row.put_int("time", time());
post_row(&peer, &row);
let mut s = DataObject::new();
s.put_int("ttl", ttl);
set_prefs(&peer, &s)
