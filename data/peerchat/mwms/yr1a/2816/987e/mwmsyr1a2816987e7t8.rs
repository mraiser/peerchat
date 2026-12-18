for p in chat_peers() {
  // a chat whose timer is off can still hold timed messages from before
  let _ = prefs(&p);
  purge(&p);
}
"OK".to_string()
