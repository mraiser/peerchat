var me = this;
var ME = document.getElementById(me.UUID);
var root = ME.querySelector('.pc');

// ---- small helpers ----
function q(s, r){ return (r || root).querySelector(s); }
function qa(s, r){ return Array.prototype.slice.call((r || root).querySelectorAll(s)); }
function el(tag, cls, text){ var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function ico(id, cls){ return '<svg class="i' + (cls ? ' ' + cls : '') + '"><use href="#pc-i-' + id + '"/></svg>'; }
function esc(s){ return String(s).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function pad(n){ return n < 10 ? '0' + n : '' + n; }
function clock(t){ var d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
function day(t){
  var d = new Date(t), now = new Date();
  if (d.toDateString() == now.toDateString()) return 'Today';
  var y = new Date(now.getTime() - 86400000);
  if (d.toDateString() == y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}
function stamp(t){ return !t ? '' : day(t) == 'Today' ? clock(t) : day(t) == 'Yesterday' ? 'Yesterday' : new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); }
function store(k, v){ try { if (v === undefined) return JSON.parse(localStorage.getItem('peerchat.' + k)); localStorage.setItem('peerchat.' + k, JSON.stringify(v)); } catch (e) { return null; } }

// A peer's sphere colour: one of the facet hues, the same every time for the same peer.
var HUES = ['--f-css', '--f-3d', '--f-data', '--f-cmd', '--f-html'];
function hue(id){ var h = 0; for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0; return 'var(' + HUES[h % HUES.length] + ')'; }
function avatar(c, cls){
  var a = el('span', 'av' + (cls ? ' ' + cls : ''));
  a.style.setProperty('--hue', hue(c.id));
  a.textContent = (Array.from((c.name || '?').trim())[0] || '?').toUpperCase();
  if (c.connected) a.appendChild(el('span', 'on'));
  a.setAttribute('aria-hidden', 'true');
  return a;
}

// All state lives here; the DOM only renders it.
var S = { chats: [], peer: null, msgs: [], hits: null, query: '', calls: false, find: null };
function current(){ for (var i in S.chats) if (S.chats[i].id == S.peer) return S.chats[i]; return null; }
function chatOf(id){ for (var i in S.chats) if (S.chats[i].id == id) return S.chats[i]; return { id: id, name: id.slice(0, 8), connected: false }; }
function isMuted(c){ return !!c && (c.mute == -1 || c.mute > Date.now()); }

// Text with clickable links; `hl` marks a search term. Built from text
// nodes, so message text can never become markup.
var URL_RE = /\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]}]/gi;
function richText(box, text, hl){
  var at = 0, m;
  URL_RE.lastIndex = 0;
  while ((m = URL_RE.exec(text))) {
    marked(box, text.slice(at, m.index), hl);
    var a = el('a');
    a.href = m[0]; a.target = '_blank'; a.rel = 'noopener noreferrer';
    marked(a, m[0], hl);
    box.appendChild(a);
    at = m.index + m[0].length;
  }
  marked(box, text.slice(at), hl);
}
function marked(box, text, hl){
  if (!hl) { box.appendChild(document.createTextNode(text)); return; }
  var low = text.toLowerCase(), k = hl.toLowerCase(), at = 0, i;
  while ((i = low.indexOf(k, at)) >= 0) {
    box.appendChild(document.createTextNode(text.slice(at, i)));
    box.appendChild(el('mark', '', text.slice(i, i + k.length)));
    at = i + k.length;
  }
  box.appendChild(document.createTextNode(text.slice(at)));
}

// One to three emoji and nothing else: shown big, like Telegram.
var EMOJI_ONLY = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[‍️⃣\s#*0-9]|[\u{1F3FB}-\u{1F3FF}]|[\u{E0020}-\u{E007F}])+$/u;
function bigEmoji(text){
  if (!text || text.length > 40 || !EMOJI_ONLY.test(text) || !/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(text)) return false;
  if (/[#*0-9](?!️?⃣)/.test(text)) return false;
  var t = text.replace(/\s/g, '');
  var n = window.Intl && Intl.Segmenter ? Array.from(new Intl.Segmenter().segment(t)).length : Array.from(t).length;
  return n <= 3;
}

// Newbound's Alerts (window.NBAlerts, mounted by ⌂ on a Newbound that has
// them): the open chat claims its tag "peerchat-<peer>", so a message for the
// chat you're looking at doesn't pop up. Alerts only honours a claim while
// this tab is visible. NBAlerts may arrive after this page: synced again later.
var CLAIMED = null;
function syncClaim(){
  var a = window.NBAlerts; if (!a || !a.claim) return;
  var want = S.peer ? 'peerchat-' + S.peer : null;
  if (CLAIMED == want) return;
  if (CLAIMED) a.unclaim(CLAIMED);
  if (want) a.claim(want);
  CLAIMED = want;
}

// ---- chat list ----
function chatRow(c){
  var row = el('button', 'row' + (c.id == S.peer ? ' on' : ''));
  row.type = 'button';
  row.setAttribute('role', 'listitem');
  row.appendChild(avatar(c));
  var mid = el('span', 'mid'), top = el('span', 'top');
  top.appendChild(el('span', 'name', c.name));
  if (isMuted(c)) top.insertAdjacentHTML('beforeend', ico('belloff', 's'));
  mid.appendChild(top);
  var last = el('span', 'last');
  if (c.last && c.last_me) last.appendChild(el('span', 'who', 'You: '));
  last.appendChild(document.createTextNode(c.last || 'No messages yet'));
  mid.appendChild(last);
  row.appendChild(mid);
  var end = el('span', 'end');
  end.appendChild(el('span', 'time', stamp(c.time)));
  var b = el('span', 'badge' + (isMuted(c) ? ' mute' : '') + (c.unread > 0 ? '' : ' empty'), c.unread > 99 ? '99+' : String(c.unread || 0));
  end.appendChild(b);
  row.appendChild(end);
  row.title = c.name + (c.connected ? ' · online' : ' · offline');
  row.addEventListener('click', function(){ open(c.id); });
  return row;
}

function sorted(){
  return S.chats.slice().sort(function(a, b){
    return (b.time - a.time) || (b.connected - a.connected) || a.name.localeCompare(b.name);
  });
}

function renderList(){
  var list = q('.list');
  list.textContent = '';
  q('.none').hidden = S.chats.length > 0 || !!S.query;
  if (S.query) return renderSearch(list);
  sorted().forEach(function(c){ list.appendChild(chatRow(c)); });
}

function renderSearch(list){
  var k = S.query.toLowerCase();
  var names = sorted().filter(function(c){ return c.name.toLowerCase().indexOf(k) >= 0; });
  if (names.length) {
    list.appendChild(el('div', 'seclbl', 'Chats'));
    names.forEach(function(c){ list.appendChild(chatRow(c)); });
  }
  if (S.hits == null) { if (!names.length) list.appendChild(el('div', 'noresult', 'Searching…')); return; }
  if (S.hits.length) {
    list.appendChild(el('div', 'seclbl', 'Messages'));
    S.hits.forEach(function(h){
      var c = chatOf(h.peer);
      var b = el('button', 'hit');
      b.type = 'button';
      b.appendChild(avatar(c));
      var mid = el('span', 'mid');
      mid.appendChild(el('span', 'name', c.name));
      var snip = el('span', 'snip');
      if (h.me) snip.appendChild(el('span', 'who', 'You: '));
      marked(snip, snippet(h.text, k), S.query);
      mid.appendChild(snip);
      b.appendChild(mid);
      b.appendChild(el('span', 'time', stamp(h.time)));
      b.addEventListener('click', function(){ open(h.peer, h.id); });
      list.appendChild(b);
    });
  }
  if (!names.length && !S.hits.length) list.appendChild(el('div', 'noresult', 'Nothing found for “' + S.query + '”.'));
}
// The words around the match, so a hit deep in a long message still shows it.
function snippet(text, k){
  var i = text.toLowerCase().indexOf(k);
  var s = i > 40 ? '…' + text.slice(i - 30) : text;
  return s.replace(/\s+/g, ' ');
}

var searchTimer = null;
function setQuery(v){
  S.query = v.trim();
  q('.qk').hidden = !!v;
  q('.qx').hidden = !v;
  S.hits = null;
  clearTimeout(searchTimer);
  if (S.query.length >= 2) {
    var asked = S.query;
    searchTimer = setTimeout(function(){
      send_search(asked, function(r){
        if (asked != S.query) return;
        S.hits = r && r.status == 'ok' && Array.isArray(r.data) ? r.data : [];
        renderList();
      });
    }, 200);
  }
  else S.hits = [];
  renderList();
}
q('.q').addEventListener('input', function(){ setQuery(this.value); });
q('.q').addEventListener('keydown', function(e){
  if (e.key == 'Escape') { e.stopPropagation(); this.value = ''; setQuery(''); this.blur(); }
});
q('.qx').addEventListener('click', function(){ var i = q('.q'); i.value = ''; setQuery(''); i.focus(); });

function loadChats(){
  send_chats(function(r){
    if (!r || r.status != 'ok' || !Array.isArray(r.data)) return;
    S.chats = r.data;
    var c = current();
    // an incoming message for the open thread (seen here without the event): read it
    if (c && c.unread > 0) { c.unread = 0; loadThread(); }
    renderList();
    renderHead();
    if (!q('.drawer').hidden) renderDrawer();
  });
}

// ---- header + chat head ----
function muteText(c){
  if (!isMuted(c)) return 'On';
  if (c.mute == -1) return 'Muted';
  return 'Muted until ' + (day(c.mute) == 'Today' ? clock(c.mute) : stamp(c.mute) + ' ' + clock(c.mute));
}

function renderHead(){
  var c = current();
  q('.hd .sep').hidden = q('.hd .crumb').hidden = !c;
  q('.hd .title').classList.toggle('link', !!c);
  if (!c) return;
  q('.hd .crumb').textContent = c.name;
  var who = q('.ch .who');
  var old = q('.av', who); who.replaceChild(avatar(c, 'sm'), old);
  q('.nm', who).textContent = c.name;
  if (isMuted(c)) q('.nm', who).insertAdjacentHTML('beforeend', ico('belloff', 's'));
  var st = q('.stt', who);
  st.textContent = c.connected ? 'online' : 'offline · messages wait until they connect';
  st.classList.toggle('on', !!c.connected);
  qa('.ch .calls').forEach(function(b){ b.hidden = !S.calls; });
  q('[data-act=call]').title = 'Call ' + c.name;
  q('[data-act=video]').title = 'Video call ' + c.name;
  var th = q('.thread');
  th.className = 'thread' + (c.bg ? ' bg bg-' + c.bg : '');
  if (S.find) th.classList.add('finding');
}

// ---- thread ----
function msgEl(m){
  var b = el('div', 'msg');
  b.dataset.id = m.id;
  if (m.me) b.classList.add('me');
  if (m.me && !m.sent) b.classList.add('pending');
  var big = bigEmoji(m.text);
  if (big) b.classList.add('big');
  var t = el('div', 'txt');
  if (big) t.textContent = m.text.trim(); else richText(t, m.text);
  var meta = el('span', 'meta');
  meta.appendChild(el('span', '', clock(m.time)));
  if (m.me) {
    meta.insertAdjacentHTML('beforeend', m.sent ? '<span class="tick" title="Delivered">' + ico('check', 's') + '</span>' : '<span title="Waiting to be delivered">' + ico('clock', 's') + '</span>');
  }
  if (big) { b.appendChild(t); b.appendChild(meta); }
  else { t.appendChild(meta); b.appendChild(t); }
  b.title = new Date(m.time).toLocaleString();
  return b;
}

function renderThread(){
  var box = q('.thread');
  var atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  box.textContent = '';
  if (!S.msgs.length) box.appendChild(el('div', 'hello', 'No messages yet. Say hello.'));
  var last = '';
  S.msgs.forEach(function(m){
    var d = day(m.time);
    if (d != last) { box.appendChild(el('div', 'day', d)); last = d; }
    box.appendChild(msgEl(m));
  });
  if (S.goto) { var g = S.goto; S.goto = null; S.jump = false; if (flash(g)) return; }
  if (atEnd || S.jump) { box.scrollTop = box.scrollHeight; S.jump = false; }
}

function flash(id){
  var m = q('.thread .msg[data-id="' + CSS.escape(id) + '"]');
  if (!m) return false;
  m.scrollIntoView({ block: 'center' });
  m.classList.remove('flash'); void m.offsetWidth; m.classList.add('flash');
  return true;
}

function loadThread(){
  var p = S.peer;
  if (!p) return;
  send_history(p, function(r){
    if (S.peer != p || !r || r.status != 'ok' || !Array.isArray(r.data)) return;
    S.msgs = r.data;
    renderThread();
    if (S.find) runFind(true);
  });
}

function open(id, goto){
  closePop();
  if (S.peer != id) closeFind();
  S.peer = id;
  S.msgs = [];
  S.jump = true;
  S.goto = goto || null;
  root.classList.add('open');
  q('.blank').hidden = true;
  q('[data-bar=head]').hidden = !!S.find;
  q('.thread').hidden = q('.comp').hidden = false;
  var c = current();
  if (c) c.unread = 0;
  renderList();
  renderHead();
  renderThread();
  loadThread();
  if (!q('.drawer').hidden) renderDrawer();
  syncClaim();
  if (!goto && window.matchMedia('(min-width: 641px)').matches) q('.cmp').focus();
}

function back(){
  S.peer = null;
  closeFind();
  closeDrawer();
  root.classList.remove('open');
  q('.blank').hidden = false;
  q('[data-bar=head]').hidden = q('.thread').hidden = q('.comp').hidden = true;
  renderList();
  renderHead();
  syncClaim();
}

// ---- find in this chat ----
function openFind(){
  S.find = { hits: [], i: -1 };
  q('[data-bar=head]').hidden = true;
  q('[data-bar=find]').hidden = false;
  var f = q('.fq'); f.value = ''; q('.ch .cnt').textContent = ''; f.focus();
}
function closeFind(){
  if (!S.find) return;
  S.find = null;
  q('[data-bar=find]').hidden = true;
  q('[data-bar=head]').hidden = !S.peer;
}
function runFind(keep){
  var k = q('.fq').value.trim().toLowerCase();
  var hits = !k ? [] : S.msgs.filter(function(m){ return m.text.toLowerCase().indexOf(k) >= 0; }).map(function(m){ return m.id; });
  var was = S.find.hits[S.find.i];
  S.find.hits = hits;
  S.find.i = keep && hits.indexOf(was) >= 0 ? hits.indexOf(was) : hits.length - 1;
  showFind(!keep);
}
function showFind(go){
  var f = S.find;
  q('.ch .cnt').textContent = !q('.fq').value.trim() ? '' : f.hits.length ? (f.i + 1) + ' of ' + f.hits.length : 'none';
  if (go && f.i >= 0) flash(f.hits[f.i]);
}
function stepFind(d){
  var f = S.find; if (!f || !f.hits.length) return;
  f.i = (f.i + d + f.hits.length) % f.hits.length;
  showFind(true);
}
q('.fq').addEventListener('input', function(){ runFind(false); });
q('.fq').addEventListener('keydown', function(e){
  if (e.key == 'Enter') { e.preventDefault(); stepFind(e.shiftKey ? 1 : -1); }
  if (e.key == 'Escape') { e.stopPropagation(); closeFind(); }
});

// ---- popovers: one at a time, opened where you click ----
var popEl = null;
function closePop(){ if (popEl) { popEl.remove(); popEl = null; } qa('.ib.on').forEach(function(b){ if (b.dataset.act != 'info') b.classList.remove('on'); }); }
function openPop(content, at, cls, opts){
  closePop();
  opts = opts || {};
  var p = el('div', 'pop' + (cls ? ' ' + cls : ''));
  p.setAttribute('role', opts.role || 'menu');
  if (typeof content == 'string') p.innerHTML = content; else p.appendChild(content);
  root.appendChild(p);
  popEl = p;
  p._anchor = at;
  if (at && at.classList && at.classList.contains('ib')) at.classList.add('on');
  place(p, at, opts);
  return p;
}
function place(p, at, opts){
  var rr = root.getBoundingClientRect(), r = at.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight;
  var x = opts.alignRight ? r.right - rr.left - w : r.left - rr.left;
  x = Math.max(8, Math.min(x, rr.width - w - 8));
  var below = r.bottom - rr.top + 4, above = r.top - rr.top - h - 4;
  var y = opts.above || (below + h > rr.height - 8 && above > 8) ? above : below;
  p.style.left = x + 'px';
  p.style.top = Math.max(8, Math.min(y, rr.height - h - 8)) + 'px';
}
document.addEventListener('mousedown', function(e){
  if (popEl && !popEl.contains(e.target) && !(popEl._anchor && popEl._anchor.contains(e.target))) closePop();
});
function toast(text, ms){
  var t = q('.toast'); if (t) t.remove();
  t = el('div', 'toast', text);
  t.setAttribute('role', 'status');
  root.appendChild(t);
  setTimeout(function(){ t.remove(); }, ms || 3200);
}

// ---- Peerchat settings (⚙): this browser only ----
function enterSends(){ var v = store('enterSends'); return v == null ? true : !!v; }
function settingsPop(at){
  var p = openPop('<div class="ttl">Peerchat settings</div>'
    + '<button class="tgl" type="button" data-k="enter"><span>Enter sends the message<br><small style="color:var(--text-dim)">Off: Ctrl+Enter sends, Enter adds a line</small></span><i class="tog' + (enterSends() ? ' on' : '') + '"></i></button>'
    + '<div class="hr"></div>'
    + '<a class="mi" href="../app/index.html#settings-alerts" target="_blank" rel="noopener">' + ico('bell') + 'Alerts for all apps' + '<span class="ck">' + ico('ext', 's') + '</span></a>', at, '', { alignRight: true });
  q('[data-k=enter]', p).addEventListener('click', function(){
    store('enterSends', !enterSends());
    q('.tog', this).classList.toggle('on', enterSends());
  });
}

// ---- emoji picker (offline: the list ships with Peerchat) ----
var EMOJI = null;
var CAT_ICON = { Recent: '🕘', Smileys: '😀', People: '👋', Nature: '🌲', Food: '🍕', Travel: '✈️', Activity: '⚽', Objects: '💡', Symbols: '❤️', Flags: '🏁' };
function loadEmoji(cb){
  if (EMOJI) return cb(EMOJI);
  fetch('../app/asset/peerchat/emoji.json', { credentials: 'same-origin' }).then(function(r){ return r.json(); }).then(function(d){
    EMOJI = d.groups.map(function(g){
      return { name: g[0], items: g[1].split('\n').map(function(l){ var i = l.indexOf(' '); return { e: l.slice(0, i), n: l.slice(i + 1) }; }) };
    });
    cb(EMOJI);
  }).catch(function(){ cb(null); });
}
function recent(){ return store('recentEmoji') || []; }
function useEmoji(e){ var r = recent().filter(function(x){ return x != e; }); r.unshift(e); store('recentEmoji', r.slice(0, 27)); }

function emojiPicker(at, onPick){
  var p = openPop('<div class="sb"><div class="field">' + ico('search', 's') + '<input placeholder="Search emoji" aria-label="Search emoji"></div></div><div class="grid"><div class="emo-empty empty">Loading…</div></div><div class="catbar"></div>', at, 'emo', { alignRight: true, above: true, role: 'dialog' });
  var grid = q('.grid', p), input = q('input', p);
  function draw(k){
    grid.textContent = '';
    if (!EMOJI) { grid.appendChild(el('div', 'empty', 'The emoji list could not be loaded.')); return; }
    var words = k.toLowerCase().split(/\s+/).filter(Boolean);
    var groups = words.length ? [{ name: 'Results', items: [].concat.apply([], EMOJI.map(function(g){ return g.items; })).filter(function(x){
      return words.every(function(w){ return x.n.indexOf(w) >= 0; });
    }) }] : [{ name: 'Recent', items: recent().map(function(e){ return { e: e, n: '' }; }) }].concat(EMOJI);
    groups.forEach(function(g){
      if (!g.items.length) return;
      var c = el('div', 'cat', g.name); c.dataset.cat = g.name; grid.appendChild(c);
      var box = el('div', 'g');
      g.items.forEach(function(x){
        var b = el('button', '', x.e); b.type = 'button'; if (x.n) b.title = x.n;
        b.addEventListener('click', function(){ useEmoji(x.e); onPick(x.e); });
        box.appendChild(b);
      });
      grid.appendChild(box);
    });
    if (!grid.children.length) grid.appendChild(el('div', 'empty', 'No emoji for “' + k + '”.'));
  }
  loadEmoji(function(){
    if (popEl != p) return;
    var bar = q('.catbar', p);
    ['Recent'].concat((EMOJI || []).map(function(g){ return g.name; })).forEach(function(n){
      var b = el('button', '', CAT_ICON[n] || '•'); b.type = 'button'; b.title = n;
      b.addEventListener('click', function(){ input.value = ''; draw(''); var c = q('[data-cat="' + n + '"]', grid); if (c) grid.scrollTop = c.offsetTop - grid.offsetTop; });
      bar.appendChild(b);
    });
    draw('');
    place(p, at, { alignRight: true, above: true });
  });
  input.addEventListener('input', function(){ draw(input.value.trim()); grid.scrollTop = 0; });
  input.addEventListener('keydown', function(e){ if (e.key == 'Escape') { e.stopPropagation(); closePop(); q('.cmp').focus(); } });
  setTimeout(function(){ input.focus(); }, 0);
}

function insertText(t){
  var c = q('.cmp'), s = c.selectionStart, e = c.selectionEnd;
  c.value = c.value.slice(0, s) + t + c.value.slice(e);
  c.selectionStart = c.selectionEnd = s + t.length;
  fit();
}

// ---- chat info drawer ----
function openDrawer(){ q('.drawer').hidden = false; root.classList.add('info'); qa('[data-act=info].ib').forEach(function(b){ b.classList.add('on'); }); renderDrawer(); }
function closeDrawer(){ q('.drawer').hidden = true; root.classList.remove('info'); qa('[data-act=info].ib').forEach(function(b){ b.classList.remove('on'); }); }

var BGS = [['', 'None'], ['dots', 'Dots'], ['dusk', 'Dusk'], ['lake', 'Lake'], ['pine', 'Pine']];
function renderDrawer(){
  var c = current(), d = q('.drawer');
  if (!c) return closeDrawer();
  d.innerHTML = '<div class="dh"><span>Chat info</span><button class="ib" data-act="info-close" title="Close" aria-label="Close chat info">' + ico('x') + '</button></div>'
    + '<div class="db">'
    + '<div class="prof"><span class="slot"></span><div class="pn">' + esc(c.name) + '</div><div class="ps' + (c.connected ? ' on' : '') + '">' + (c.connected ? 'online' : 'offline') + '</div>'
    + '<div class="pacts">'
    + (S.calls ? '<button class="btn sec" data-act="call">' + ico('phone', 's') + 'Call</button><button class="btn sec" data-act="video">' + ico('video', 's') + 'Video call</button>' : '')
    + '<button class="btn sec" data-act="peers">' + ico('peers', 's') + 'Open in Peers' + ico('ext', 's') + '</button></div></div>'
    + '<div class="sec"><div class="seclbl">Notifications</div>'
    + '<button class="lnk" data-act="mute"><span>Alerts for this chat</span><span class="v">' + ico(isMuted(c) ? 'belloff' : 'bell', 's') + esc(muteText(c)) + '</span></button>'
    + '<div class="help">Muting stops pop-ups and notifications for this chat. Messages still arrive. <a href="../app/index.html#settings-alerts" target="_blank" rel="noopener">Alerts for all apps</a></div></div>'
    + '<div class="sec"><div class="seclbl">Chat background</div><div class="swatches">'
    + BGS.map(function(b){ return '<button type="button" data-bg="' + b[0] + '" class="' + ((c.bg || '') == b[0] ? 'on' : '') + '" title="' + b[1] + '" aria-label="Background: ' + b[1] + '">' + (b[0] ? '' : 'None') + '</button>'; }).join('')
    + '</div><div class="help">Only on this device. ' + esc(c.name) + ' sees their own background.</div></div>'
    + '<div class="sec"><div class="seclbl">Export</div><button class="btn sec" data-act="export">' + ico('export', 's') + 'Export chat as text</button>'
    + '<div class="help">A .txt file with every message in this chat, saved by your browser.</div></div>'
    + '</div>';
  q('.slot', d).replaceWith(avatar(c, 'lg'));
  qa('.swatches button', d).forEach(function(b){
    b.addEventListener('click', function(){ setChat(c.id, { bg: b.dataset.bg }); });
  });
}

function setChat(peer, settings){
  send_chat_settings(peer, settings, function(r){
    if (!r || r.status != 'ok' || !r.data) return toast('That setting could not be saved.');
    var c = chatOf(peer);
    c.mute = r.data.mute; c.bg = r.data.bg;
    renderList(); renderHead();
    if (!q('.drawer').hidden) renderDrawer();
  });
}

function mutePop(at){
  var c = current(); if (!c) return;
  var H = 3600000, now = Date.now();
  var opts = [['On', 0], ['Mute for 1 hour', now + H], ['Mute for 8 hours', now + 8 * H], ['Mute for 1 day', now + 24 * H], ['Mute until I turn it back on', -1]];
  var cur = !isMuted(c) ? 0 : c.mute == -1 ? -1 : null;
  var p = openPop('<div class="ttl">Alerts for ' + esc(c.name) + '</div>' + opts.map(function(o, i){
    var on = (i == 0 && cur === 0) || (i == 4 && cur === -1);
    return '<button class="mi" data-i="' + i + '">' + ico(i == 0 ? 'bell' : 'belloff') + esc(o[0]) + (on ? '<span class="ck">' + ico('check', 's') + '</span>' : '') + '</button>';
  }).join(''), at, '', { alignRight: true });
  qa('.mi', p).forEach(function(b){
    b.addEventListener('click', function(){ closePop(); setChat(c.id, { mute: opts[+b.dataset.i][1] }); });
  });
}

function exportChat(){
  var c = current(); if (!c) return;
  send_export(c.id, function(r){
    if (!r || r.status != 'ok' || !Array.isArray(r.data)) return toast('The chat could not be exported.');
    var d = new Date(), stampNow = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    var lines = ['Peerchat: chat with ' + c.name, 'Exported ' + d.toLocaleString() + ' from this device', ''];
    r.data.forEach(function(m){
      var t = new Date(m.time);
      var when = t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate()) + ' ' + clock(m.time);
      lines.push('[' + when + '] ' + (m.me ? 'You' : c.name) + ': ' + m.text.replace(/\n/g, '\n    '));
    });
    var a = el('a');
    a.href = URL.createObjectURL(new Blob([lines.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' }));
    a.download = 'Peerchat - ' + c.name.replace(/[\\/:*?"<>|]/g, '_') + ' - ' + stampNow + '.txt';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function(){ URL.revokeObjectURL(a.href); }, 10000);
    toast('Exported ' + r.data.length + ' message' + (r.data.length == 1 ? '' : 's') + '.');
  });
}

// ---- calls (only when the Calls app is installed here) ----
function checkCalls(){
  fetch('../calls/index.html', { method: 'HEAD', credentials: 'same-origin' }).then(function(r){
    S.calls = r.ok; renderHead(); if (!q('.drawer').hidden) renderDrawer();
  }).catch(function(){});
}
function call(kind){
  var c = current(); if (!c) return;
  closePop();
  var w = window.open('../calls/index.html#call=' + c.id + '&kind=' + kind, '_blank');
  toast(w ? 'Calling ' + c.name + ' in the Calls tab.' : 'Your browser blocked the Calls tab. Allow pop-ups for this page and try again.', 4000);
}

// ---- clicks: one handler for every data-act button ----
root.addEventListener('click', function(e){
  var b = e.target.closest('[data-act]');
  if (!b || !root.contains(b)) return;
  var a = b.dataset.act;
  if (a == 'list') { if (S.peer) back(); }
  else if (a == 'back') back();
  else if (a == 'settings') popEl && popEl._anchor == b ? closePop() : settingsPop(b);
  else if (a == 'info') q('.drawer').hidden ? openDrawer() : closeDrawer();
  else if (a == 'info-close') closeDrawer();
  else if (a == 'find') S.find ? closeFind() : openFind();
  else if (a == 'find-up') stepFind(-1);
  else if (a == 'find-down') stepFind(1);
  else if (a == 'find-close') closeFind();
  else if (a == 'call') call('audio');
  else if (a == 'video') call('video');
  else if (a == 'peers') window.open('../peer/index.html', '_blank');
  else if (a == 'mute') mutePop(b);
  else if (a == 'export') exportChat();
  else if (a == 'emoji') popEl && popEl._anchor == b ? closePop() : emojiPicker(b, insertText);
});

// ---- composer ----
var input = q('.cmp');
function fit(){
  input.style.height = 'auto';
  input.style.height = Math.min(input.scrollHeight + 2, 160) + 'px';
  q('.send').disabled = !input.value.trim();
}
input.addEventListener('input', fit);
input.addEventListener('keydown', function(e){
  if (e.key != 'Enter' || e.isComposing) return;
  var send = enterSends() ? !e.shiftKey && !e.ctrlKey && !e.metaKey : (e.ctrlKey || e.metaKey);
  if (send) { e.preventDefault(); submit(); }
});
q('.comp').addEventListener('submit', function(e){ e.preventDefault(); submit(); });
function submit(){
  var text = input.value.trim(), p = S.peer;
  if (!text || !p) return;
  input.value = '';
  fit();
  send_send(p, text, function(r){
    var m = r && r.status == 'ok' && r.data && r.data.id ? r.data : null;
    if (!m) {
      // not stored: give the text back rather than lose it
      if (S.peer == p && !input.value) { input.value = text; fit(); }
      toast('That message could not be saved: ' + ((r && (r.msg || (r.data && r.data.msg))) || 'unknown error'), 5000);
      return;
    }
    if (S.peer == p) { S.msgs.push(m); S.jump = true; renderThread(); }
    loadChats();
  });
}

// ---- keyboard: / searches all chats, Esc closes the top layer ----
document.addEventListener('keydown', function(e){
  var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) || document.activeElement.isContentEditable;
  if (e.key == '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); q('.q').focus(); return; }
  if (e.key == 'Escape') {
    if (popEl) { closePop(); return; }
    if (S.find) { closeFind(); return; }
    if (!q('.drawer').hidden) { closeDrawer(); return; }
  }
});

// ---- live updates: events when the websocket is up, a slow poll regardless ----
function subscribe(){
  if (typeof SOCK == 'undefined' || !SOCK || SOCK.readyState != 1) return setTimeout(subscribe, 500);
  subscribe_event('peerchat', 'MESSAGE', function(d){
    if (d && d.peer == S.peer) loadThread();
    loadChats();
  });
  subscribe_event('peer', 'UPDATE', loadChats);
}

me.ready = function(){
  loadChats();
  subscribe();
  checkCalls();
  setInterval(loadChats, 15000);
  setInterval(syncClaim, 2000);
  // A link to one chat (an alert's): peerchat/index.html#<peer id>
  var h = location.hash.replace(/^#/, '');
  if (/^[0-9a-fA-F-]{36}$/.test(h)) open(h);
};
