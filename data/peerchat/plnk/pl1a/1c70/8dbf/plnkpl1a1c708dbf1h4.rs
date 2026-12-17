let peer = nn_session.try_get_string("username").unwrap_or_default();
if !valid(&peer) { panic!("peerchat receive is for peer connections only"); }
if id.is_empty() || id.len() > 64 || text.is_empty() || text.len() > MAX_TEXT { panic!("bad message"); }

let dup = messages(&peer).iter().any(|m| !m.get_boolean("me") && m.get_string("id") == id);
if !dup {
  let now = now_ms();
  let mut row = DataObject::new();
  row.put_string("id", &id);
  row.put_boolean("me", false);
  row.put_string("text", &text);
  row.put_int("time", now);
  row.put_int("sent_time", time);
  append(&peer, &row);
  touch(&peer, &text, now, 1);
  nudge(&peer);
  // Newbound's Alerts ("peerchat.message", _ASSETS/alerts.json): a pop-up on
  // any open page, or a system notification. A page showing this chat claims
  // the tag, so it gets none. An older Newbound has no NOTIFY handler, and the
  // event goes nowhere.
  if muted(&peer) { return "OK".to_string(); }
  let name = crate::api::peer::peer::peers().objects().into_iter().map(|p| p.object())
    .find(|p| p.try_get_string("id").unwrap_or_default() == peer)
    .and_then(|p| p.try_get_string("name").ok()).unwrap_or(peer.clone());
  let mut a = DataObject::new();
  a.put_string("kind", "peerchat.message");
  a.put_string("title", &name);
  a.put_string("body", &text);
  a.put_string("url", &format!("../peerchat/index.html#{}", peer));
  a.put_string("tag", &format!("peerchat-{}", peer));
  let mut d = DataObject::new();
  d.put_object("alert", a);
  flowlang::appserver::fire_event("app", "NOTIFY", d);
}
"OK".to_string()