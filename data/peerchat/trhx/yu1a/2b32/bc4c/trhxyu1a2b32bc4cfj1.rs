// The Chats moon in Peers (data/peerchat/_ASSETS/moons.json, scope local): how many
// unread chats each peer has sent to this device, muted chats left out (muted()
// is time-based). A pure read of the peerchat_state record in the runtime library
// (the one state() reads): no write, no probe, no purge. Admin only: only Peers on
// this device asks. {by_peer: {<uuid>: {show, n, badge}}}; peers with nothing unread
// are left out.
let st = state();
let mut by = DataObject::new();
for (peer, e) in st.objects() {
  if !valid(&peer) || !e.is_object() { continue; }
  let n = e.object().try_get_int("unread").unwrap_or(0);
  if n <= 0 || muted(&peer) { continue; }
  let mut o = DataObject::new();
  o.put_boolean("show", true);
  o.put_int("n", n);
  o.put_string("badge", &if n > 9 { "9+".to_string() } else { n.to_string() });
  by.put_object(&peer, o);
}
let mut d = DataObject::new();
d.put_object("by_peer", by);
let mut r = DataObject::new();
r.put_string("status", "ok");
r.put_object("data", d);
r
