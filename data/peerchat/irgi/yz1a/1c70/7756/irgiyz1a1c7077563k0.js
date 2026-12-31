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
// The kit (app.ui), once it's in (uiReady): the header, the parts, the phone width.
var UI = null;
// Phones (one pane at a time) are under 760 px, like the CSS's
// @media (max-width: 759px): app.ui's ui.phone (docs/kit.md), the same number
// until it's in.
var PHONE_PX = 760;
function isPhone(){ return UI && UI.phone ? UI.phone.matches : window.matchMedia('(max-width: ' + (PHONE_PX - 1) + 'px)').matches; }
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

// A person's colour (DESIGN.md X.7): one of the eight avatar pairs, a hash of
// their peer id mod 8, so it's the same every time and in every app. Returns
// the class (a1-a8) that sets --av and --av-text.
function hue(id){ var h = 0; id = id || ''; for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0; return 'a' + (h % 8 + 1); }
function avatar(c, cls){
  var a = el('span', 'av ' + hue(c.id) + (cls ? ' ' + cls : ''));
  a.appendChild(el('span', 'ini', (Array.from((c.name || '?').trim())[0] || '?').toUpperCase()));
  if (c.connected) a.appendChild(el('span', 'on'));
  a.setAttribute('aria-hidden', 'true');
  return a;
}

// All state lives here; the DOM only renders it.
var S = { me: null, chats: [], peer: null, msgs: [], hits: null, query: '', calls: false, find: null, spoiled: {}, bar: null, xfer: {}, uploads: [], filter: 'all', all: null, mtab: 'media' };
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

// Formatting (version 2 messages): entities [{t, o, l, u?, d?}] over the
// text in UTF-16 units. Rendered from text nodes and a fixed set of elements,
// so nothing a peer sends can become markup.
var NEST = ['pre', 'code', 'link', 'spoiler', 'date', 'b', 'i', 'u', 's'];
function fmtDate(d){ return new Date(d).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
function renderEnts(box, text, ents, opts){
  opts = opts || {};
  ents = (ents || []).filter(function(e){ return e.o >= 0 && e.l > 0 && e.o + e.l <= text.length; });
  if (!ents.length) { if (opts.edit) box.appendChild(document.createTextNode(text)); else richText(box, text, opts.hl); return; }
  var cuts = [0, text.length];
  ents.forEach(function(e){ cuts.push(e.o, e.o + e.l); });
  cuts = cuts.filter(function(v, i, a){ return a.indexOf(v) == i; }).sort(function(a, b){ return a - b; });
  var quote = null, qel = null;
  for (var k = 0; k + 1 < cuts.length; k++) {
    var a = cuts[k], b = cuts[k + 1];
    var on = ents.filter(function(e){ return e.o <= a && e.o + e.l >= b; });
    var q = on.filter(function(e){ return e.t == 'quote'; })[0] || null;
    if (q !== quote) { quote = q; qel = q ? box.appendChild(el('blockquote')) : null; }
    var host = qel || box, seg = text.slice(a, b);
    // A quote's own leading/trailing line break is the block edge, not text.
    if (qel && b == q.o + q.l) seg = seg.replace(/\n$/, '');
    var date = on.filter(function(e){ return e.t == 'date'; })[0];
    var leaf;
    if (date) {
      leaf = el('span', 'datechip');
      leaf.dataset.d = date.d;
      leaf.title = new Date(date.d).toString();
      leaf.innerHTML = ico('cal');
      leaf.appendChild(document.createTextNode(opts.edit ? text.slice(a, date.o + date.l) : fmtDate(date.d)));
      if (opts.edit) leaf.contentEditable = 'false';
      // a date already covers its whole run: skip to its end
      while (k + 2 < cuts.length && cuts[k + 2] <= date.o + date.l) k++;
    }
    else {
      leaf = document.createDocumentFragment();
      var linked = on.some(function(e){ return e.t == 'link'; });
      if (opts.edit || linked) marked(leaf, seg, opts.hl); else richText(leaf, seg, opts.hl);
    }
    NEST.slice().reverse().forEach(function(t){
      var e = on.filter(function(x){ return x.t == t; })[0];
      if (!e || t == 'date') return;
      var w;
      if (t == 'link') { w = el('a'); w.href = e.u; if (!opts.edit) { w.target = '_blank'; w.rel = 'noopener noreferrer'; } }
      else if (t == 'spoiler') w = el('span', 'spoiler');
      else w = el(t == 'pre' ? 'pre' : t);
      w.appendChild(leaf); leaf = w;
    });
    host.appendChild(leaf);
  }
  tidyQuotes(box);
}
// The line breaks around a quote are its block edges: drop them from the text beside it.
function edgeText(n, last){
  while (n && n.nodeType == 1 && n.tagName != 'BLOCKQUOTE') n = last ? n.lastChild : n.firstChild;
  return n && n.nodeType == 3 ? n : null;
}
function tidyQuotes(box){
  qa('blockquote', box).forEach(function(b){
    var p = edgeText(b.previousSibling, true), n = edgeText(b.nextSibling, false);
    if (p && /\n$/.test(p.data)) p.data = p.data.slice(0, -1);
    if (n && /^\n/.test(n.data)) n.data = n.data.slice(1);
  });
}

// One to three emoji and nothing else: shown big, as a picture (DESIGN.md X.8).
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
// chat you're looking at doesn't pop up. Alerts only honors a claim while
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
// The kit's side-list row (.nb-row around its .nb-row-b button): the theme draws it.
function chatRow(c){
  var w = el('div', 'nb-row pc-rw' + (c.id == S.peer ? ' on' : ''));
  var row = el('button', 'nb-row-b row' + (c.id == S.peer ? ' on' : ''));
  w.appendChild(row);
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
  var b = el('span', 'nb-count badge' + (isMuted(c) ? ' mute' : ' red') + (c.unread > 0 ? '' : ' empty'), c.unread > 99 ? '99+' : String(c.unread || 0));
  end.appendChild(b);
  row.appendChild(end);
  row.title = c.name + (c.connected ? ' · online' : ' · offline');
  row.addEventListener('click', function(){ open(c.id); });
  return w;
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

var FILTERS = [['all', 'All'], ['media', 'Media'], ['files', 'Files'], ['links', 'Links']];
function hitKind(h){ if (h.file) return h.file.kind == 'photo' || h.file.kind == 'video' ? 'media' : h.file.kind == 'file' ? 'files' : 'other'; return new RegExp(URL_RE.source, 'i').test(h.text) ? 'links' : 'text'; }
function renderSearch(list){
  var k = S.query.toLowerCase();
  var chips = el('div', 'filt');
  FILTERS.forEach(function(f){
    var b = el('button', 'chip' + (S.filter == f[0] ? ' on' : ''), f[1]); b.type = 'button';
    b.addEventListener('click', function(){ S.filter = f[0]; renderList(); });
    chips.appendChild(b);
  });
  list.appendChild(chips);
  var names = S.filter != 'all' ? [] : sorted().filter(function(c){ return c.name.toLowerCase().indexOf(k) >= 0; });
  var hits = (S.hits || []).filter(function(h){ return S.filter == 'all' || hitKind(h) == S.filter; });
  if (names.length) {
    list.appendChild(el('div', 'nb-mlabel seclbl', 'Chats'));
    names.forEach(function(c){ list.appendChild(chatRow(c)); });
  }
  if (S.hits == null) { if (!names.length) list.appendChild(el('div', 'noresult', 'Searching…')); return; }
  if (hits.length) {
    list.appendChild(el('div', 'nb-mlabel seclbl', 'Messages'));
    hits.forEach(function(h){
      var c = chatOf(h.peer);
      var w = el('div', 'nb-row pc-rw pc-hitw');
      var b = el('button', 'nb-row-b hit');
      w.appendChild(b);
      b.type = 'button';
      b.appendChild(avatar(c));
      var mid = el('span', 'mid');
      mid.appendChild(el('span', 'name', c.name));
      var snip = el('span', 'snip');
      if (h.me) snip.appendChild(el('span', 'who', 'You: '));
      if (h.file) snip.appendChild(document.createTextNode({ photo: '📷 ', video: '🎬 ', voice: '🎤 ', round: '⏺ ', sticker: '✨ ' }[h.file.kind] || '📄 '));
      marked(snip, h.text ? snippet(h.text, k) : h.file ? h.file.name : '', S.query);
      mid.appendChild(snip);
      b.appendChild(mid);
      b.appendChild(el('span', 'time', stamp(h.time)));
      b.addEventListener('click', function(){ open(h.peer, h.id); });
      list.appendChild(w);
    });
  }
  if (!names.length && !hits.length) list.appendChild(el('div', 'noresult', 'Nothing found for “' + S.query + '”.'));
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

// The header is the kit's (app:header): "Peerchat", or "Peerchat ▸ Marc" with
// "Peerchat" the way back to the list (nb-header-title); on a phone with chat
// info open, "Peerchat ▸ Marc ▸ Info", "Marc" back to the chat (nb-header-step).
// If the header comes after the page starts, the path follows it (nb-header-ready).
var PATH_AT = null, PATH_WAIT = false;
function hdrApi(){ var h = ME.querySelector('.pc-hdr'); return h && h.api && h.api.setPath ? h.api : null; }
function renderPath(){
  var c = current(), steps = c ? [{ label: c.name }] : [];
  if (c && isPhone() && !q('.drawer').hidden) steps.push({ label: 'Info' });
  var h = hdrApi();
  if (!h) {
    if (!PATH_WAIT) { PATH_WAIT = true; document.addEventListener('nb-header-ready', function(){ PATH_WAIT = false; renderPath(); }, { once: true }); }
    return;
  }
  var k = JSON.stringify(steps);
  if (PATH_AT === k) return;
  PATH_AT = k;
  h.setPath(steps);
}
function hdrBtn(k){ return ME.querySelector(k == 'settings' ? '.nb-hdr-gear' : '.nb-hdr a[aria-label="Help"]'); }
function renderHead(){
  var c = current();
  renderPath();
  if (!c) return;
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
  if (c.bg == 'photo') th.style.setProperty('--bgimg', 'url("' + bgUrl(c) + '")'); else th.style.removeProperty('--bgimg');
  if (S.find) th.classList.add('finding');
}

// ---- thread ----
function find(id, me){ for (var i = 0; i < S.msgs.length; i++) if (S.msgs[i].id == id && (me == null || !!S.msgs[i].me == !!me)) return S.msgs[i]; return null; }
function plain(m){ var t = (m.text || '').replace(/\s+/g, ' ').trim(); if (!m.file) return t; var l = { photo: '📷 Photo', video: '🎬 Video', voice: '🎤 Voice message', round: '⏺ Video message', bg: '🖼 Chat background', sticker: '✨ Sticker' }[m.file.kind] || '📄 ' + m.file.name; return t ? l + ' · ' + t : l; }
function replyQuote(r){
  var t = find(r.id, r.me), c = current();
  var q = el('button', 'rq ' + hue(r.me ? S.me : S.peer) + (t ? '' : ' gone'));
  q.type = 'button';
  q.appendChild(el('span', 'n', r.me ? 'You' : (c ? c.name : '')));
  q.appendChild(el('span', 'q', t ? plain(t) : 'Deleted message'));
  if (t) q.addEventListener('click', function(e){ e.stopPropagation(); flash(t.id); });
  return q;
}
function reactions(m){
  var box = el('div', 'rxs'), groups = [];
  (m.rx || []).forEach(function(x){
    var g = groups.filter(function(g){ return g.e == x.e; })[0];
    if (!g) groups.push(g = { e: x.e, n: 0, mine: false });
    g.n++; if (x.me) g.mine = true;
  });
  groups.forEach(function(g){
    var b = el('button', 'rx' + (g.mine ? ' mine' : ''));
    b.type = 'button';
    b.title = g.mine ? 'Take your reaction back' : 'React with ' + g.e;
    b.appendChild(el('span', 'e', g.e));
    if (g.n > 1) b.appendChild(el('span', 'c', String(g.n)));
    b.addEventListener('click', function(e){ e.stopPropagation(); react(m, g.mine ? '' : g.e); });
    box.appendChild(b);
  });
  return groups.length ? box : null;
}
// ---- files in messages ----
function human(n){ return n < 1024 ? n + ' B' : n < 1048576 ? Math.round(n / 1024) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(1) + ' GB'; }
function extOf(name){ var m = /\.([a-z0-9]{1,5})$/i.exec(name || ''); return m ? m[1].toUpperCase() : 'FILE'; }
var EXT_HUE = { PDF: '--f-html', ZIP: '--f-data', RAR: '--f-data', '7Z': '--f-data', GZ: '--f-data', DOC: '--f-css', DOCX: '--f-css', TXT: '--f-css', MD: '--f-css', XLS: '--f-3d', XLSX: '--f-3d', CSV: '--f-3d', PPT: '--f-cmd', PPTX: '--f-cmd' };
function mediaUrl(fid, dl, peer){ return '../peerchat/media?peer=' + encodeURIComponent(peer || S.peer) + '&fid=' + encodeURIComponent(fid) + '&dl=' + (dl ? 1 : 0); }
function dur(ms){ var s = Math.round((ms || 0) / 1000); return Math.floor(s / 60) + ':' + pad(s % 60); }
function fitBox(f){
  var w = f.w || 320, h = f.h || 240, k = Math.min(1, 320 / w, 320 / h);
  return { w: Math.max(120, Math.round(w * k)), h: Math.max(80, Math.round(h * k)) };
}
function xferOf(f){ return S.xfer[f.fid] || null; }
function progressBar(pct){ var b = el('div', 'bar'); var i = el('i'); i.style.width = Math.round(pct * 100) + '%'; b.appendChild(i); return b; }
function fileState(m, f){
  // What a file needs from the user: nothing (on this device), wait (coming), or a click.
  if (m.have) return 'have';
  var x = xferOf(f);
  if (x && x.state == 'going') return 'going';
  if (x && x.state != 'done') return 'failed';
  return m.me ? 'gone' : 'get';
}
function mediaBlock(m, f){
  var box = fitBox(f), st = fileState(m, f);
  var ph = el('button', 'ph' + (st == 'have' ? '' : ' wait'));
  ph.type = 'button';
  ph.style.width = box.w + 'px'; ph.style.height = box.h + 'px';
  ph.dataset.fid = f.fid;
  if (st == 'have') {
    if (f.kind == 'photo') { var img = el('img'); img.loading = 'lazy'; img.alt = f.name; img.src = mediaUrl(f.fid); ph.appendChild(img); }
    else { var v = el('video'); v.preload = 'metadata'; v.muted = true; v.src = mediaUrl(f.fid) + '#t=0.1'; ph.appendChild(v); ph.insertAdjacentHTML('beforeend', '<span class="pl"><span>' + ico('play') + '</span></span>'); }
    if (f.kind == 'video' && f.dur) ph.appendChild(el('span', 'sz', dur(f.dur)));
    ph.title = 'Open ' + f.name;
    ph.addEventListener('click', function(e){ e.stopPropagation(); viewer(m); });
  }
  else {
    ph.appendChild(el('span', 'sz', human(f.size) + (f.kind == 'video' && f.dur ? ' · ' + dur(f.dur) : '')));
    if (st == 'going') { var x = xferOf(f); ph.appendChild(progressBar(x.total ? x.done / x.total : 0)); ph.title = 'Downloading…'; }
    else if (st == 'gone') { ph.title = 'The file is no longer on this device'; ph.style.cursor = 'default'; }
    else {
      ph.insertAdjacentHTML('beforeend', '<span class="pl get"><span>' + ico('dl') + '</span></span>');
      ph.title = st == 'failed' ? 'The download failed: ' + xferOf(f).state + '. Click to try again.' : 'Download ' + human(f.size);
      ph.addEventListener('click', function(e){ e.stopPropagation(); fetchFile(m); });
    }
  }
  return ph;
}
function fileBlock(m, f){
  var st = fileState(m, f), row = el('div', 'file');
  var ic = el('button', 'fic');
  ic.type = 'button';
  ic.style.setProperty('--fc', 'var(' + (EXT_HUE[extOf(f.name)] || '--f-css') + ')');
  ic.textContent = extOf(f.name).slice(0, 4);
  var dl = el('span', 'dl' + (st == 'get' || st == 'failed' ? ' on' : ''));
  dl.innerHTML = ico('dl');
  ic.appendChild(dl);
  ic.title = st == 'have' ? 'Save ' + f.name : st == 'get' || st == 'failed' ? 'Download ' + human(f.size) : '';
  ic.addEventListener('click', function(e){ e.stopPropagation(); if (st == 'have') saveFile(f); else if (st == 'get' || st == 'failed') fetchFile(m); });
  row.appendChild(ic);
  var mid = el('div', 'fmid');
  mid.appendChild(el('div', 'fn', f.name));
  var fs = el('div', 'fs');
  fs.dataset.fid = f.fid;
  if (st == 'going') { var x = xferOf(f); fs.textContent = human(x.done) + ' of ' + human(f.size); mid.appendChild(fs); mid.appendChild(progressBar(x.total ? x.done / x.total : 0)); }
  else {
    fs.appendChild(document.createTextNode(human(f.size) + ' · '));
    if (st == 'have') { var ok = el('span', 'ok', m.me ? 'sent' : 'saved'); fs.appendChild(ok); }
    else if (st == 'gone') fs.appendChild(el('span', '', 'no longer on this device'));
    else if (st == 'failed') { fs.appendChild(el('span', 'bad', 'download failed · ')); var r = el('button', '', 'try again'); r.type = 'button'; r.addEventListener('click', function(e){ e.stopPropagation(); fetchFile(m); }); fs.appendChild(r); }
    else { var g = el('button', '', 'download'); g.type = 'button'; g.addEventListener('click', function(e){ e.stopPropagation(); fetchFile(m); }); fs.appendChild(g); }
    mid.appendChild(fs);
  }
  row.appendChild(mid);
  return row;
}
function waveBars(w, n){
  var levels = (w || '').split('').map(function(ch){ return (ch.charCodeAt(0) - 97) / 25; });
  if (!levels.length) for (var i = 0; i < n; i++) levels.push(.25 + .2 * Math.abs(Math.sin(i * 1.7)));
  var out = [];
  for (var j = 0; j < n; j++) out.push(levels[Math.floor(j * levels.length / n)] || 0);
  return out;
}
var PLAYING = null;
function heard(fid, set){ var h = store('heard') || {}; if (set) { h[fid] = 1; var k = Object.keys(h); if (k.length > 500) delete h[k[0]]; store('heard', h); } return !!h[fid]; }
function voiceBlock(m, f){
  var st = fileState(m, f), row = el('div', 'voice');
  var b = el('button', 'play' + (st == 'have' ? '' : ' get'));
  b.type = 'button';
  b.innerHTML = ico(st == 'have' ? 'play' : 'dl');
  b.setAttribute('aria-label', st == 'have' ? 'Play voice message' : 'Download voice message');
  row.appendChild(b);
  var mid = el('div', 'fmid');
  var wave = el('div', 'wave');
  waveBars(f.wave, 36).forEach(function(v){ var i = el('i'); i.style.height = Math.max(3, Math.round(4 + v * 22)) + 'px'; wave.appendChild(i); });
  mid.appendChild(wave);
  var vm = el('div', 'vmeta'); vm.dataset.fid = f.fid;
  vm.appendChild(el('span', 'd', dur(f.dur)));
  if (!m.me && st == 'have' && !heard(f.fid)) vm.appendChild(el('span', 'unheard'));
  if (st == 'going') vm.appendChild(el('span', '', 'downloading…'));
  if (st == 'failed') vm.appendChild(el('span', 'bad', 'download failed'));
  mid.appendChild(vm);
  row.appendChild(mid);
  b.addEventListener('click', function(e){
    e.stopPropagation();
    if (st == 'get' || st == 'failed') return fetchFile(m);
    if (st != 'have') return;
    playVoice(m, f, b, wave, vm);
  });
  return row;
}
function stopPlaying(){ if (PLAYING) { PLAYING.media.pause(); PLAYING.done(); PLAYING = null; } }
function playVoice(m, f, btn, wave, vm){
  if (PLAYING && PLAYING.fid == f.fid) return stopPlaying();
  stopPlaying();
  var a = new Audio(mediaUrl(f.fid)), bars = qa('i', wave), d = q('.d', vm);
  var tick = function(){ var p = a.duration ? a.currentTime / a.duration : 0; bars.forEach(function(x, i){ x.classList.toggle('p', i / bars.length < p); }); d.textContent = dur(a.currentTime * 1000) + ' / ' + dur(f.dur); };
  var done = function(){ btn.innerHTML = ico('play'); bars.forEach(function(x){ x.classList.remove('p'); }); d.textContent = dur(f.dur); };
  PLAYING = { fid: f.fid, media: a, done: done };
  a.addEventListener('timeupdate', tick);
  a.addEventListener('ended', function(){ PLAYING = null; done(); });
  a.play().then(function(){
    btn.innerHTML = ico('pause');
    if (!m.me) { heard(f.fid, true); var u = q('.unheard', vm); if (u) u.remove(); }
  }, function(){ PLAYING = null; toast('This browser cannot play that recording.'); });
}
function roundBlock(m, f){
  var st = fileState(m, f), b = el('button', 'round');
  b.type = 'button';
  b.setAttribute('aria-label', st == 'have' ? 'Play video message' : 'Download video message');
  if (st == 'have') { var v = el('video'); v.preload = 'metadata'; v.playsInline = true; v.src = mediaUrl(f.fid) + '#t=0.1'; b.appendChild(v); }
  b.insertAdjacentHTML('beforeend', '<span class="pl' + (st == 'have' ? '' : ' get') + '"><span>' + ico(st == 'have' ? 'play' : 'dl') + '</span></span>'
    + '<svg class="ring" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48.5" fill="none" stroke="var(--accent)" stroke-width="3" stroke-dasharray="304.7" stroke-dashoffset="304.7"/></svg>'); // design-ok: a progress ring, not an icon
  b.addEventListener('click', function(e){
    e.stopPropagation();
    if (st == 'get' || st == 'failed') return fetchFile(m);
    if (st != 'have') return;
    var v = q('video', b), ring = q('.ring circle', b);
    if (PLAYING && PLAYING.fid == f.fid) return stopPlaying();
    stopPlaying();
    v.muted = false; v.currentTime = 0;
    var done = function(){ b.classList.remove('playing'); ring.setAttribute('stroke-dashoffset', '304.7'); };
    PLAYING = { fid: f.fid, media: v, done: done };
    v.ontimeupdate = function(){ ring.setAttribute('stroke-dashoffset', String(304.7 * (1 - (v.duration ? v.currentTime / v.duration : 0)))); };
    v.onended = function(){ PLAYING = null; done(); };
    v.play().then(function(){ b.classList.add('playing'); if (!m.me) heard(f.fid, true); }, function(){ PLAYING = null; toast('This browser cannot play that recording.'); });
  });
  return b;
}
function saveFile(f){ var a = el('a'); a.href = mediaUrl(f.fid, true); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); }
function fetchFile(m){
  var f = m.file;
  S.xfer[f.fid] = { done: 0, total: f.size, state: 'going' };
  renderThread();
  send_fetch(S.peer, m.id, function(r){ if (!r || r.status != 'ok') { S.xfer[f.fid] = { done: 0, total: f.size, state: (r && r.msg) || 'not sent' }; renderThread(); } else pollXfer(); });
}
var xferTimer = null;
function pollXfer(){
  if (xferTimer) return;
  xferTimer = setTimeout(function(){
    xferTimer = null;
    send_transfers(function(r){
      if (!r || r.status != 'ok' || !Array.isArray(r.data)) return;
      var busy = false, finished = false;
      r.data.forEach(function(t){
        if (t.peer != S.peer) return;
        var was = S.xfer[t.fid];
        S.xfer[t.fid] = { done: t.done, total: t.total, state: t.state };
        if (t.state == 'going') busy = true;
        else if (was && was.state == 'going') finished = true;
      });
      if (finished) loadThread(); else if (busy) updateBars();
      if (busy) pollXfer();
    });
  }, 600);
}
function updateBars(){
  qa('.thread [data-fid]').forEach(function(n){
    var x = S.xfer[n.dataset.fid]; if (!x || x.state != 'going') return;
    var b = n.classList.contains('fs') ? n.parentNode.querySelector('.bar i') : n.querySelector('.bar i');
    if (b) b.style.width = Math.round((x.total ? x.done / x.total : 0) * 100) + '%';
    if (n.classList.contains('fs')) n.textContent = human(x.done) + ' of ' + human(x.total);
  });
}

// A background the peer suggested (or I did): a card, not a bubble.
function bgCard(m){
  var c = current(), name = c ? c.name : '';
  var card = el('div', 'sys');
  card.dataset.id = m.id;
  var sw = el('span', 'sw');
  if (m.have) sw.style.backgroundImage = 'url("' + mediaUrl(m.file.fid) + '")';
  card.appendChild(sw);
  card.appendChild(el('span', '', m.me ? 'You suggested a chat background to ' + name + '.' : name + ' suggested a chat background.'));
  if (!m.me) {
    var acts = el('span', 'acts');
    var use = el('button', 'btn pri', 'Use it'); use.type = 'button';
    use.disabled = !m.have;
    use.addEventListener('click', function(){
      send_bg_photo(S.peer, m.id, 'message', function(r){
        if (!r || r.status != 'ok') return toast('That background could not be used.');
        var cc = current(); if (cc) { cc.bg = 'photo'; cc.bgv = Date.now(); } renderHead(); if (!q('.drawer').hidden) renderDrawer();
        toast('Background set for this chat.');
      });
    });
    var no = el('button', 'btn quiet', 'No thanks'); no.type = 'button';
    no.addEventListener('click', function(){ send_delete(S.peer, [m.id], false, function(){ loadThread(); }); });
    acts.appendChild(use); acts.appendChild(no);
    card.appendChild(acts);
  }
  return card;
}

// Disappearing messages: how long, said the human way.
var TTLS = [[0, 'Off'], [86400, '1 day'], [604800, '1 week'], [2592000, '1 month']];
function ttlText(t){
  for (var i = 0; i < TTLS.length; i++) if (TTLS[i][0] == t) return TTLS[i][1];
  return t % 86400 == 0 ? t / 86400 + ' days' : t % 3600 == 0 ? t / 3600 + ' hours' : t % 60 == 0 ? (t / 60) + (t == 60 ? ' minute' : ' minutes') : t + ' seconds';
}
function left(m){
  var ms = m.time + m.ttl * 1000 - Date.now();
  return ms <= 0 ? '0s' : ms < 6e4 ? Math.ceil(ms / 1000) + 's' : ms < 36e5 ? Math.ceil(ms / 6e4) + 'm' : ms < 864e5 ? Math.ceil(ms / 36e5) + 'h' : Math.ceil(ms / 864e5) + 'd';
}
function sysLine(m){
  var c = current(), who = m.me ? 'You' : (c ? c.name : '');
  var t = m.sys == 'clear' ? who + ' cleared the chat history' + (m.me ? ' and asked ' + (c ? c.name : 'them') + ' to clear theirs.' : '.')
    : m.ttl ? who + ' set messages to disappear after ' + ttlText(m.ttl) + '.' : who + ' turned off disappearing messages.';
  var d = el('div', 'day sysline', t);
  d.dataset.id = m.id;
  d.title = new Date(m.time).toLocaleString();
  return d;
}

function msgEl(m){
  if (m.sys) return sysLine(m);
  if (m.file && m.file.kind == 'bg') return bgCard(m);
  var b = el('div', 'msg');
  b.dataset.id = m.id;
  b.dataset.me = m.me ? '1' : '';
  if (m.me) b.classList.add('me');
  if (m.me && !m.sent) b.classList.add('pending');
  var f = m.file;
  var big = !f && !m.reply && !(m.ents && m.ents.length) && bigEmoji(m.text);
  if (big) b.classList.add('big');
  if (f && (f.kind == 'photo' || f.kind == 'video')) b.classList.add('media');
  else if (f && f.kind == 'voice') b.classList.add('att', 'voicem');
  else if (f && f.kind == 'round') b.classList.add('roundm');
  else if (f && f.kind == 'sticker') b.classList.add('big', 'stkmsg');
  else if (f) b.classList.add('att');
  if (f && !m.text) b.classList.add('nocap'); else if (f) b.classList.add('cap');
  if (m.reply) b.appendChild(replyQuote(m.reply));
  if (f) b.appendChild(f.kind == 'photo' || f.kind == 'video' ? mediaBlock(m, f) : f.kind == 'voice' ? voiceBlock(m, f) : f.kind == 'round' ? roundBlock(m, f) : f.kind == 'sticker' ? stickerBlock(m, f) : fileBlock(m, f));
  if (f && f.kind == 'round') b.appendChild(el('span', 'dur', dur(f.dur)));
  var t = el('div', 'txt');
  if (big) t.textContent = m.text.trim(); else renderEnts(t, m.text, m.ents);
  if (S.spoiled[m.id]) qa('.spoiler', t).forEach(function(x){ x.classList.add('open'); });
  var meta = el('span', 'meta');
  if (m.ttl) { var tt = el('span', 'ttl'); tt.innerHTML = ico('timer', 's'); tt.appendChild(document.createTextNode(left(m))); tt.title = 'Disappears ' + new Date(m.time + m.ttl * 1000).toLocaleString(); meta.appendChild(tt); }
  if (m.edited) meta.appendChild(el('span', 'ed', 'edited'));
  meta.appendChild(el('span', '', clock(m.time)));
  if (m.me) {
    meta.insertAdjacentHTML('beforeend', m.sent ? '<span class="tick" title="Delivered">' + ico('check', 's') + '</span>' : '<span title="Waiting to be delivered">' + ico('clock', 's') + '</span>');
  }
  var rx = reactions(m);
  if (big || (f && f.kind == 'sticker')) {
    if (big) b.appendChild(t);
    var foot = el('div', 'foot');
    if (rx) foot.appendChild(rx);
    foot.appendChild(meta);
    b.appendChild(foot);
  }
  else if (f && !m.text) {
    b.appendChild(meta);
    if (rx) b.appendChild(rx);
  }
  else {
    t.appendChild(meta);
    b.appendChild(t);
    if (rx) b.appendChild(rx);
  }
  var chev = el('button', 'chev');
  chev.type = 'button'; chev.title = 'Message menu'; chev.setAttribute('aria-label', 'Message menu');
  chev.innerHTML = ico('chev', 's');
  chev.addEventListener('click', function(e){ e.stopPropagation(); msgMenu(m, chev); });
  b.appendChild(chev);
  b.title = new Date(m.time).toLocaleString() + (m.edited ? ' · edited' : '');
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
  S.uploads.filter(function(u){ return u.peer == S.peer; }).forEach(function(u){ box.appendChild(uploadEl(u)); });
  if (S.msgs.some(function(m){ return m.file && !m.have && !m.me; })) pollXfer();
  if (popEl && popEl._mid) {
    var n = q('.thread .msg[data-id="' + CSS.escape(popEl._mid) + '"]');
    if (n) popEl._anchor = popEl._chev ? q('.chev', n) : n; else closePop();
  }
  if (S.goto) { var g = S.goto; S.goto = null; S.jump = false; if (flash(g)) return; }
  if (atEnd || S.jump) { box.scrollTop = box.scrollHeight; S.jump = false; }
}

// Touch screens have no hover and no right-click: a tap on a message opens its menu.
q('.thread').addEventListener('click', function(e){
  if (!window.matchMedia('(hover: none)').matches || e.target.closest('a, button, .spoiler, .rx, .rq, video')) return;
  var b = e.target.closest('.msg');
  if (!b || String(window.getSelection())) return;
  var m = find(b.dataset.id, !!b.dataset.me);
  if (m && !m.sys) msgMenu(m, b, b);
});
q('.thread').addEventListener('click', function(e){
  var sp = e.target.closest('.spoiler');
  if (!sp || sp.classList.contains('open')) return;
  var m = sp.closest('.msg');
  qa('.spoiler', m).forEach(function(x){ x.classList.add('open'); });
  S.spoiled[m.dataset.id] = true;
});
q('.thread').addEventListener('dblclick', function(e){
  var b = e.target.closest('.msg');
  if (!b || e.target.closest('a, .rx, .rq, .chev, .spoiler')) return;
  var m = find(b.dataset.id, !!b.dataset.me);
  if (m) { window.getSelection().removeAllRanges(); var mine = (m.rx || []).filter(function(x){ return x.me; })[0]; react(m, mine && mine.e == '👍' ? '' : '👍'); }
});
q('.thread').addEventListener('contextmenu', function(e){
  var b = e.target.closest('.msg');
  if (!b || e.target.closest('a') || String(window.getSelection())) return;
  var m = find(b.dataset.id, !!b.dataset.me);
  if (!m || m.sys) return;
  e.preventDefault();
  msgMenu(m, pointAt(e.clientX, e.clientY), b);
});
function pointAt(x, y){ return { getBoundingClientRect: function(){ return { left: x, right: x, top: y, bottom: y, width: 0, height: 0 }; }, contains: function(){ return false; } }; }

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
  stopPlaying();
  if (S.peer != id) { closeFind(); closeBar(); S.spoiled = {}; S.clearing = false; }
  S.peer = id;
  S.msgs = [];
  S.jump = true;
  S.goto = goto || null;
  root.classList.add('open');
  q('.blank').hidden = true;
  hideFmt();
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
  if (!goto && !isPhone()) { input.focus(); savedRange = null; }
}

function back(){
  S.peer = null;
  closeFind();
  closeBar();
  closeDrawer();
  root.classList.remove('open');
  q('.blank').hidden = false;
  q('[data-bar=head]').hidden = q('.thread').hidden = q('.comp').hidden = q('.cbar').hidden = true;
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
  p._mid = opts.mid || null;
  p._chev = !!(at && at.classList && at.classList.contains('chev'));
  if (at && at.classList && at.classList.contains('ib')) at.classList.add('on');
  place(p, at, opts);
  // content (pictures, fonts) can still grow it: place it again once laid out
  requestAnimationFrame(function(){ if (popEl == p) place(p, at, opts); });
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
function toast(text, ms, action){
  var t = q('.toast'); if (t) t.remove();
  t = el('div', 'toast', text);
  t.setAttribute('role', 'status');
  if (action) {
    var b = el('button', 'act', action.label); b.type = 'button';
    b.addEventListener('click', function(){ t.remove(); action.run(); });
    t.appendChild(b); t.classList.add('has-act');
  }
  root.appendChild(t);
  setTimeout(function(){ t.remove(); }, ms || 3200);
}

// ---- Peerchat settings (⚙ in the header): this browser only ----
// The kit's popover (a sheet on phones) with the kit's switch. ⚙ again, Escape
// or a click outside closes it.
function enterSends(){ var v = store('enterSends'); return v == null ? true : !!v; }
// Peerchat settings is the kit's drawer (DESIGN.md §X.12 v1.17: the drawer
// ⚙ opens ends with This app, the kit's ui.thisApp); ⚙ again closes it
var SETD = null;
function settingsPop(at){
  if (SETD) { SETD.close(); return; }
  closePop();
  var body = el('div', 'pc-set');
  var row = UI.sw({ label: 'Enter sends the message', row: true, on: enterSends(), onChange: function(on){ store('enterSends', on); } });
  body.appendChild(row);
  var help = el('p', 'nb-help pc-set-help', 'Off: Ctrl+Enter sends, Enter adds a line.');
  help.id = 'pc-set-help';
  row.sw.setAttribute('aria-describedby', help.id);
  body.appendChild(help);
  body.appendChild(el('div', 'pc-set-hr'));
  body.appendChild(alertsLink('pc-set-alerts'));
  var d = UI.drawer({ title: 'Peerchat settings', body: body, from: at, onClose: function(){ if (SETD === d) SETD = null; } });
  if (!d) return;
  SETD = d;
  // an older Newbound has no This app
  if (UI.thisApp) UI.thisApp(d.body, { id: 'peerchat' });
}
// "Alerts for all apps": Alert settings under the bell, on this page when the
// header has the bell (admins), else on the Applications page, in a new tab.
function alertsLink(cls){
  var a = el('a', cls, 'Alerts for all apps');
  a.href = '../app/index.html#settings-alerts'; a.target = '_blank'; a.rel = 'noopener';
  a.addEventListener('click', function(e){
    var h = hdrApi();
    var bell = ME.querySelector('.nb-hdr [data-nb-bell]');
    if (!h || !h.openAlerts || !bell || bell.hidden) return;
    e.preventDefault();
    if (UI) UI.closePop();
    h.openAlerts('settings');
  });
  return a;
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

function emojiPicker(at, onPick, o){
  o = o || {};
  var tabs = o.title ? '' : '<div class="tabs" role="tablist"><button type="button" class="tab on" data-tab="emoji" role="tab">Emoji</button><button type="button" class="tab" data-tab="stickers" role="tab">Stickers</button></div>';
  var p = openPop((o.title ? '<div class="ttl">' + esc(o.title) + '</div>' : tabs) + '<div class="sb"><div class="nb-pagefind field">' + ico('search', 's') + '<input placeholder="Search emoji" aria-label="Search emoji"></div></div><div class="grid"><div class="emo-empty empty">Loading…</div></div><div class="catbar"></div>', at, 'emo', { alignRight: !o.title, above: !o.title, role: 'dialog', mid: o.mid });
  var grid = q('.grid', p), input = q('input', p);
  function draw(k){
    grid.textContent = '';
    if (!EMOJI) { grid.appendChild(el('div', 'empty', 'The emoji list could not be loaded.')); return; }
    var words = k.toLowerCase().split(/\s+/).filter(Boolean);
    // whole-word matches first: "fire" finds 🔥 before 🚒
    var rank = function(x){ var n = ' ' + x.n + ' '; return n == ' ' + words.join(' ') + ' ' ? 0 : words.every(function(w){ return n.indexOf(' ' + w + ' ') >= 0; }) ? 1 : 2; };
    var groups = words.length ? [{ name: 'Results', items: [].concat.apply([], EMOJI.map(function(g){ return g.items; })).filter(function(x){
      return words.every(function(w){ return x.n.indexOf(w) >= 0; });
    }).map(function(x, i){ return { x: x, r: rank(x), i: i }; }).sort(function(a, b){ return a.r - b.r || a.i - b.i; }).map(function(o){ return o.x; }) }] : [{ name: o.quick ? 'Quick' : 'Recent', items: (o.quick || recent()).map(function(e){ return { e: e, n: '' }; }) }].concat(EMOJI);
    groups.forEach(function(g){
      if (!g.items.length) return;
      var c = el('div', 'cat', g.name); c.dataset.cat = g.name; grid.appendChild(c);
      var box = el('div', 'g');
      g.items.forEach(function(x){
        var b = el('button', x.e == o.mine ? 'mine' : '', x.e); b.type = 'button'; if (x.n) b.title = x.n;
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
    [o.quick ? 'Quick' : 'Recent'].concat((EMOJI || []).map(function(g){ return g.name; })).forEach(function(n){
      var b = el('button', '', n == 'Quick' ? '⭐' : CAT_ICON[n] || '•'); b.type = 'button'; b.title = n;
      b.addEventListener('click', function(){ input.value = ''; draw(''); var c = q('[data-cat="' + n + '"]', grid); if (c) grid.scrollTop = c.offsetTop - grid.offsetTop; });
      bar.appendChild(b);
    });
    draw('');
    place(p, at, { alignRight: !o.title, above: !o.title });
  });
  input.addEventListener('input', function(){ if (p._tab == 'stickers') return; draw(input.value.trim()); grid.scrollTop = 0; });
  qa('[data-tab]', p).forEach(function(t){
    t.addEventListener('click', function(){
      qa('[data-tab]', p).forEach(function(x){ x.classList.toggle('on', x == t); });
      p._tab = t.dataset.tab; store('pickerTab', p._tab);
      q('.sb', p).hidden = q('.catbar', p).hidden = p._tab == 'stickers';
      if (p._tab == 'stickers') stickerGrid(grid); else { input.value = ''; draw(''); }
    });
  });
  if (!o.title && store('pickerTab') == 'stickers') setTimeout(function(){ var t = q('[data-tab=stickers]', p); if (t && popEl == p) t.click(); }, 0);
  input.addEventListener('keydown', function(e){ if (e.key == 'Escape') { e.stopPropagation(); closePop(); if (!o.title) q('.cmp').focus(); } });
  setTimeout(function(){ input.focus(); }, 0);
}

// ---- chat info drawer ----
function openDrawer(){ S.all = null; loadAll(); q('.drawer').hidden = false; root.classList.add('info'); qa('[data-act=info].ib').forEach(function(b){ b.classList.add('on'); }); renderDrawer(); renderPath(); }
function closeDrawer(){ S.clearing = false; q('.drawer').hidden = true; root.classList.remove('info'); qa('[data-act=info].ib').forEach(function(b){ b.classList.remove('on'); }); renderPath(); }

var BGS = [['', 'None'], ['dots', 'Dots'], ['dusk', 'Dusk'], ['lake', 'Lake'], ['pine', 'Pine']];
function bgUrl(c){ return '../peerchat/bg?peer=' + encodeURIComponent(c.id) + '&v=' + (c.bgv || 0); }
function linksOf(m){
  var out = [], re = new RegExp(URL_RE.source, 'gi'), x;
  (m.ents || []).forEach(function(e){ if (e.t == 'link') out.push(e.u); });
  while ((x = re.exec(m.text || ''))) out.push(x[0]);
  return out.filter(function(u, i, a){ return a.indexOf(u) == i; });
}
function sharedMedia(){
  var all = (S.all || []).slice().reverse();
  return {
    media: all.filter(function(m){ return m.file && (m.file.kind == 'photo' || m.file.kind == 'video'); }),
    files: all.filter(function(m){ return m.file && m.file.kind == 'file'; }),
    links: [].concat.apply([], all.map(function(m){ return linksOf(m).map(function(u){ return { u: u, m: m }; }); }))
  };
}
// Chat info's explanations are in ⓘs next to what they explain (DESIGN.md
// §X.13; Alex, Dec 22): they show with Show details on. Rules, warnings and
// what a change does stay on screen (the disappearing-messages line, the
// clear confirm's rule, and what an older Peerchat on the other side means
// for your messages: Alex, Dec 30).
function infoBtn(name, text){ return UI && UI.info ? UI.info({ name: name, text: text }) : ''; }
function renderDrawer(){
  var c = current(), d = q('.drawer');
  if (!c) return closeDrawer();
  var sm = sharedMedia(), keep = q('.db', d) ? q('.db', d).scrollTop : 0;
  d.innerHTML = '<div class="dh"><span>Chat info</span><button class="ib" data-act="info-close" title="Close" aria-label="Close chat info">' + ico('x') + '</button></div>'
    + '<div class="db">'
    + '<div class="prof"><span class="slot"></span><div class="pn">' + esc(c.name) + (UI && UI.info ? UI.info({ name: c.name, text: 'The device your messages to ' + c.name + ' go to.', details: [{ title: 'Peer ID', value: c.id }].concat(c.v ? [{ title: 'Peerchat on their device', value: 'version ' + c.v }] : []) }) : '') + '</div><div class="ps' + (c.connected ? ' on' : '') + '">' + (c.connected ? 'online' : 'offline') + '</div>'
    + '<div class="pacts">'
    + (S.calls ? '<button class="btn sec" data-act="call">' + ico('phone', 's') + 'Call</button><button class="btn sec" data-act="video">' + ico('video', 's') + 'Video call</button>' : '')
    + '<button class="btn sec" data-act="peers">' + ico('peers', 's') + 'Open in Peers' + ico('ext', 's') + '</button></div></div>'
    + (c.v == 1 ? '<div class="sec"><div class="seclbl">Older Peerchat</div><div class="help" style="margin:0">' + esc(c.name) + ' has an older Peerchat. They see your messages as plain text, get a note instead of files, and get edits, deletions and reactions once they update.</div></div>' : '')
    + '<div class="sec"><div class="seclbl">Shared</div><div class="mtabs">'
    + [['media', 'Media', sm.media.length], ['files', 'Files', sm.files.length], ['links', 'Links', sm.links.length]].map(function(t){ return '<button type="button" data-mt="' + t[0] + '" class="' + (S.mtab == t[0] ? 'on' : '') + '">' + t[1] + ' <span class="c">' + t[2] + '</span></button>'; }).join('')
    + '</div><div class="mbody"></div></div>'
    + '<div class="sec"><div class="seclbl">Notifications' + infoBtn('Notifications', 'Muting stops pop-ups and notifications for this chat. Messages still arrive.') + '</div>'
    + '<button class="lnk" data-act="mute"><span>Alerts for this chat</span><span class="v">' + ico(isMuted(c) ? 'belloff' : 'bell', 's') + esc(muteText(c)) + '</span></button>'
    + '<div class="help"><span class="alerts-at"></span></div></div>'
    + '<div class="sec"><div class="seclbl">Chat background' + infoBtn('Chat background', 'Only on this device. ' + c.name + ' sees their own background, unless they use the one you suggest.') + '</div><div class="swatches">'
    + BGS.map(function(b){ return '<button type="button" data-bg="' + b[0] + '" class="' + ((c.bg || '') == b[0] ? 'on' : '') + '" title="' + b[1] + '" aria-label="Background: ' + b[1] + '">' + (b[0] ? '' : 'None') + '</button>'; }).join('')
    + (c.bg == 'photo' ? '<button type="button" data-bg="photo" class="on" title="Your photo" aria-label="Background: your photo"></button>' : '')
    + '<button type="button" class="add" data-act="bg-pick" title="Choose a photo" aria-label="Choose a photo">' + ico('plus') + '</button>'
    + '</div><label class="chk"><input type="checkbox" class="bg-suggest"' + (store('suggestBg') === false ? '' : ' checked') + '> When I choose a photo, suggest it to ' + esc(c.name) + ' too</label></div>'
    + '<div class="sec"><div class="seclbl">Disappearing messages</div><select class="ttl-sel" aria-label="Disappearing messages">'
    + TTLS.concat(TTLS.some(function(t){ return t[0] == (c.ttl || 0); }) ? [] : [[c.ttl, ttlText(c.ttl)]]).map(function(t){ return '<option value="' + t[0] + '"' + ((c.ttl || 0) == t[0] ? ' selected' : '') + '>' + t[1] + '</option>'; }).join('')
    + '</select><div class="help">New messages in this chat disappear after this time, on both devices. ' + esc(c.name) + '’s Peerchat honors it, but it can’t undo a copy or screenshot.' + (c.v == 1 ? ' ' + esc(c.name) + ' has an older Peerchat: their copies stay until they update.' : '') + '</div></div>'
    + '<div class="sec"><div class="seclbl">Export' + infoBtn('Export', 'Every message in this chat. The .zip also holds every photo, video and file that is on this device.') + '</div><div class="exp"><button class="btn sec" data-act="export">' + ico('export', 's') + 'Text only (.txt)</button><button class="btn sec" data-act="export-zip">' + ico('export', 's') + 'With media (.zip)</button></div></div>'
    + '<div class="sec"><div class="seclbl">Danger zone</div>'
    + (S.clearing ? '<div class="confirm"><p>This deletes every message and file in this chat on this device. It can’t be undone. Type <b>' + esc(c.name) + '</b> to confirm.</p>'
      + '<input type="text" class="clr-name" aria-label="Type the chat name to confirm" autocomplete="off">'
      + '<label class="chk"><input type="checkbox" class="clr-all" checked> Also ask ' + esc(c.name) + '’s device to clear its copy</label>'
      + '<div class="row2"><button class="btn quiet" data-act="clear-no" type="button">Cancel</button><button class="btn danger" data-act="clear-go" type="button" disabled>Clear history</button></div></div>'
      : '<button class="btn danger" data-act="clear" type="button">' + ico('trash', 's') + 'Clear chat history</button>')
    + '</div>'
    + '</div>';
  q('.slot', d).replaceWith(avatar(c, 'lg'));
  q('.alerts-at', d).replaceWith(alertsLink(''));
  var ph = q('[data-bg=photo]', d); if (ph) ph.style.backgroundImage = 'url("' + bgUrl(c) + '")';
  qa('.swatches button[data-bg]', d).forEach(function(b){
    b.addEventListener('click', function(){ if (b.dataset.bg != 'photo') setChat(c.id, { bg: b.dataset.bg }); });
  });
  q('.bg-suggest', d).addEventListener('change', function(){ store('suggestBg', this.checked); });
  q('.ttl-sel', d).addEventListener('change', function(){
    var t = +this.value;
    send_set_ttl(c.id, t, function(r){
      if (!r || r.status != 'ok' || !r.data) return toast('The timer could not be set.');
      c.ttl = r.data.ttl; loadThread(); renderDrawer();
    });
  });
  var cn = q('.clr-name', d);
  if (cn) {
    cn.addEventListener('input', function(){ q('[data-act=clear-go]', d).disabled = cn.value.trim().toLowerCase() != c.name.trim().toLowerCase(); });
    setTimeout(function(){ cn.focus(); }, 0);
  }
  qa('[data-mt]', d).forEach(function(b){ b.addEventListener('click', function(){ S.mtab = b.dataset.mt; renderDrawer(); }); });
  renderShared(q('.mbody', d), sm);
  q('.db', d).scrollTop = keep;
}
function renderShared(box, sm){
  var list = sm[S.mtab] || [];
  if (S.all == null) { box.appendChild(el('div', 'mempty', 'Loading…')); return; }
  if (!list.length) { box.appendChild(el('div', 'mempty', { media: 'No photos or videos yet.', files: 'No files yet.', links: 'No links yet.' }[S.mtab])); return; }
  if (S.mtab == 'media') {
    var g = el('div', 'mgrid');
    list.slice(0, 90).forEach(function(m){
      var b = el('button'); b.type = 'button'; b.title = m.file.name + ' · ' + new Date(m.time).toLocaleString();
      if (m.have) {
        if (m.file.kind == 'photo') { var i = el('img'); i.loading = 'lazy'; i.alt = m.file.name; i.src = mediaUrl(m.file.fid); b.appendChild(i); }
        else { var v = el('video'); v.preload = 'metadata'; v.muted = true; v.src = mediaUrl(m.file.fid) + '#t=0.1'; b.appendChild(v); }
        b.addEventListener('click', function(){ viewer(m); });
      }
      else { b.appendChild(el('span', '', human(m.file.size))); b.addEventListener('click', function(){ jumpTo(m); }); }
      if (m.file.kind == 'video') b.appendChild(el('span', '', dur(m.file.dur)));
      g.appendChild(b);
    });
    box.appendChild(g);
  }
  else {
    var ml = el('div', 'mlist');
    list.slice(0, 200).forEach(function(x){
      var m = x.m || x, it = el('button', 'it'); it.type = 'button';
      if (S.mtab == 'files') {
        var ic = el('span', 'fic'); ic.style.setProperty('--fc', 'var(' + (EXT_HUE[extOf(m.file.name)] || '--f-css') + ')'); ic.textContent = extOf(m.file.name).slice(0, 4);
        it.appendChild(ic);
        var mid = el('span', 'fmid'); mid.appendChild(el('span', 'fn', m.file.name)); mid.appendChild(el('span', 'fs', human(m.file.size) + ' · ' + stamp(m.time)));
        it.appendChild(mid);
        it.addEventListener('click', function(){ if (m.have) saveFile(m.file); else jumpTo(m); });
      }
      else {
        var mid2 = el('span', 'fmid'); var a = el('span', 'lk', x.u); mid2.appendChild(a); mid2.appendChild(el('span', 'fs', (m.me ? 'You' : current().name) + ' · ' + stamp(m.time)));
        it.appendChild(mid2);
        it.addEventListener('click', function(){ window.open(x.u, '_blank', 'noopener'); });
      }
      ml.appendChild(it);
    });
    box.appendChild(ml);
  }
}
function jumpTo(m){ if (isPhone()) closeDrawer(); if (!flash(m.id)) toast('That message is older than the last 500; find it in the export.'); }
function loadAll(){
  var p = S.peer; if (!p) return;
  send_export(p, function(r){ if (S.peer != p || !r || r.status != 'ok' || !Array.isArray(r.data)) return; S.all = r.data; if (!q('.drawer').hidden) renderDrawer(); });
}
q('.pick-bg').addEventListener('change', function(){
  var file = this.files && this.files[0], c = current();
  if (!file || !c) return;
  if (file.size > 20 * 1048576) return toast('Pictures for backgrounds are limited to 20 MB.');
  var suggest = store('suggestBg') !== false, uid = 'bg' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  var fd = new FormData(); fd.append('uid', uid); fd.append('offset', '0'); fd.append('chunk', file, 'chunk');
  toast('Setting the background…');
  fetch('../peerchat/upload', { method: 'POST', body: fd, credentials: 'same-origin' }).then(function(r){ return r.json(); }).then(function(r){
    if (!r || r.status != 'ok') throw new Error((r && r.msg) || 'refused');
    var done = function(r2){ if (!r2 || r2.status != 'ok') return toast('The background could not be set.'); c.bg = 'photo'; c.bgv = Date.now(); renderHead(); renderDrawer(); toast(suggest ? 'Background set, and suggested to ' + c.name + '.' : 'Background set for this chat.'); };
    if (!suggest) return send_bg_photo(c.id, uid, 'upload', done);
    send_attach(c.id, uid, { name: file.name, size: file.size, type: file.type, kind: 'bg' }, '', [], '', function(a){
      if (!a || a.status != 'ok' || !a.data) return toast('The background could not be sent.');
      S.msgs.push(a.data); renderThread(); loadChats();
      send_bg_photo(c.id, a.data.id, 'message', done);
    });
  }).catch(function(e){ toast('The background could not be set: ' + e.message); });
});
function exportZip(){
  var c = current(); if (!c) return;
  toast('Building the export…', 10000);
  send_export_zip(c.id, -new Date().getTimezoneOffset(), function(r){
    if (!r || r.status != 'ok' || !r.data) return toast('The chat could not be exported: ' + ((r && r.msg) || 'unknown error'), 5000);
    var d = new Date(), name = 'Peerchat - ' + c.name.replace(/[\\/:*?"<>|]/g, '_') + ' - ' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.zip';
    var a = el('a'); a.href = '../peerchat/export_file?peer=' + encodeURIComponent(c.id) + '&name=' + encodeURIComponent(name); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    toast('Exported ' + human(r.data.size) + ' with ' + r.data.files + ' file' + (r.data.files == 1 ? '' : 's') + '.');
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
  if (a == 'back') back();
  else if (a == 'info') q('.drawer').hidden ? openDrawer() : closeDrawer();
  else if (a == 'info-close') closeDrawer();
  else if (a == 'find') S.find ? closeFind() : openFind();
  else if (a == 'find-up') stepFind(-1);
  else if (a == 'find-down') stepFind(1);
  else if (a == 'find-close') closeFind();
  else if (a == 'call') call('audio');
  else if (a == 'video') call('video');
  else if (a == 'peers') window.open('../peer/index.html#peer=' + S.peer, '_blank');
  else if (a == 'mute') mutePop(b);
  else if (a == 'export') exportChat();
  else if (a == 'export-zip') exportZip();
  else if (a == 'clear') { S.clearing = true; renderDrawer(); }
  else if (a == 'clear-no') { S.clearing = false; renderDrawer(); }
  else if (a == 'clear-go') {
    var all = q('.drawer .clr-all').checked, cc = current();
    send_clear(cc.id, all, function(r){
      S.clearing = false;
      if (!r || r.status != 'ok') return toast('The chat could not be cleared.');
      S.msgs = []; S.all = []; loadThread(); loadChats(); renderDrawer();
      toast(all ? 'Cleared here, and asked ' + cc.name + ' to clear theirs.' : 'Cleared on this device.');
    });
  }
  else if (a == 'bg-pick') { var pb = q('.pick-bg'); pb.value = ''; pb.click(); }
  else if (a == 'emoji') popEl && popEl._anchor == b ? closePop() : emojiPicker(b, insertText);
  else if (a == 'bar-close') closeBar();
  else if (a == 'attach') popEl && popEl._anchor == b ? closePop() : attachMenu(b);
});

// ---- composer: a small rich-text box ----
var input = q('.cmp');
try { document.execCommand('styleWithCSS', false, false); } catch (e) {}
function isEmpty(){ return !input.textContent.trim() && !q('.datechip', input); }
function fit(){
  if (!input.textContent && !input.querySelector('.datechip, br + *')) { if (input.innerHTML) input.innerHTML = ''; }
  var empty = isEmpty() && !(S.bar && S.bar.kind == 'edit');
  q('.send').hidden = empty;
  q('.mic').hidden = !empty || !!REC;
  if (!REC) q('.cmp').hidden = false;
}
input.addEventListener('input', function(){ fit(); });

// The box's content as {text, ents}: the same entities a message carries.
var FMT_TAG = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', S: 's', STRIKE: 's', DEL: 's', CODE: 'code', PRE: 'pre', BLOCKQUOTE: 'quote' };
function fmtOf(n){
  if (n.tagName == 'A' && /^(https?:|mailto:)/i.test(n.getAttribute('href') || '')) return { t: 'link', u: n.getAttribute('href') };
  if (n.classList.contains('spoiler')) return { t: 'spoiler' };
  if (n.classList.contains('datechip')) return { t: 'date', d: +n.dataset.d };
  var st = n.style || {};
  if (n.tagName == 'SPAN' && (st.fontWeight == 'bold' || +st.fontWeight >= 600)) return { t: 'b' };
  if (n.tagName == 'SPAN' && st.fontStyle == 'italic') return { t: 'i' };
  return FMT_TAG[n.tagName] ? { t: FMT_TAG[n.tagName] } : null;
}
function serialize(box){
  var text = '', ents = [];
  function add(str, on){
    if (!str) return;
    var at = text.length;
    text += str;
    on.forEach(function(f){
      var last = null;
      for (var i = ents.length - 1; i >= 0; i--) if (ents[i].t == f.t && ents[i].u == f.u && ents[i].d == f.d) { last = ents[i]; break; }
      if (last && last.o + last.l == at && last._f === f) last.l += str.length;
      else { var e = { t: f.t, o: at, l: str.length, _f: f }; if (f.u) e.u = f.u; if (f.d) e.d = f.d; ents.push(e); }
    });
  }
  function walk(n, on){
    if (n.nodeType == 3) { add(n.data.replace(/ /g, ' '), on); return; }
    if (n.nodeType != 1) return;
    if (n.tagName == 'BR') { add('\n', on); return; }
    var block = /^(DIV|P|BLOCKQUOTE|PRE)$/.test(n.tagName);
    if (block && text && !/\n$/.test(text)) add('\n', on);
    var f = fmtOf(n), next = f ? on.concat([f]) : on;
    if (f && f.t == 'date') { add(n.textContent, next); }
    else for (var c = n.firstChild; c; c = c.nextSibling) walk(c, next);
    if (block && n.nextSibling) add('\n', on);
  }
  for (var c = box.firstChild; c; c = c.nextSibling) walk(c, []);
  // trim, keeping the entities on the same characters
  var lead = text.length - text.replace(/^\s+/, '').length;
  text = text.trim();
  ents = ents.map(function(e){
    var o = Math.max(0, e.o - lead), end = Math.min(text.length, e.o + e.l - lead);
    var x = { t: e.t, o: o, l: end - o }; if (e.u) x.u = e.u; if (e.d) x.d = e.d; return x;
  }).filter(function(e){ return e.l > 0; });
  return { text: text, ents: ents };
}

// Paste and drop: plain text only.
input.addEventListener('paste', function(e){
  e.preventDefault();
  var t = (e.clipboardData || window.clipboardData).getData('text/plain');
  if (t) document.execCommand('insertText', false, t);
});
input.addEventListener('drop', function(e){ e.preventDefault(); });

var savedRange = null;
function saveRange(){ var s = window.getSelection(); if (s.rangeCount && input.contains(s.anchorNode)) savedRange = s.getRangeAt(0).cloneRange(); }
function restoreRange(){
  input.focus();
  if (!savedRange) { var r = document.createRange(); r.selectNodeContents(input); r.collapse(false); savedRange = r; }
  var s = window.getSelection(); s.removeAllRanges(); s.addRange(savedRange);
}
// ---- stickers: this device's own collection; sending copies one into the chat ----
var STICKERS = null;
function stickerUrl(s){ return '../peerchat/sticker?sid=' + encodeURIComponent(s.sid) + '&v=' + s.time; }
function loadStickers(cb){ send_stickers(function(r){ STICKERS = r && r.status == 'ok' && Array.isArray(r.data) ? r.data : []; cb && cb(); }); }
function stickerGrid(grid){
  grid.textContent = '';
  if (STICKERS == null) { grid.appendChild(el('div', 'empty', 'Loading…')); return loadStickers(function(){ if (grid.isConnected) stickerGrid(grid); }); }
  var g = el('div', 'stk-g');
  var add = el('button', 'stk-add'); add.type = 'button'; add.title = 'Add a picture as a sticker'; add.setAttribute('aria-label', 'Add a sticker');
  add.innerHTML = ico('plus');
  add.addEventListener('click', function(){ var i = q('.pick-sticker'); i.value = ''; i.click(); });
  g.appendChild(add);
  STICKERS.forEach(function(st){
    var b = el('button', 'stk'); b.type = 'button'; b.title = 'Send this sticker';
    var img = el('img'); img.alt = 'Sticker'; img.loading = 'lazy'; img.src = stickerUrl(st); b.appendChild(img);
    b.addEventListener('click', function(){ closePop(); sendSticker(st); });
    b.addEventListener('contextmenu', function(e){
      e.preventDefault(); e.stopPropagation();
      removeSticker(st, grid);
    });
    g.appendChild(b);
  });
  grid.appendChild(g);
  if (!STICKERS.length) grid.appendChild(el('div', 'empty', 'No stickers yet. Add a picture with +, or choose “Add to stickers” on a photo or sticker in a chat. Right-click a sticker to remove it.'));
}
// Removing a sticker takes it out of the grid at once and offers Undo for
// UNDO_MS. The device only deletes it when that time is up, or when the page
// closes first.
var UNDO_MS = 5000, stkGone = null;
function redrawStickers(){ var g = q('.pop.emo .grid'); if (g && popEl && popEl._tab == 'stickers') stickerGrid(g); }
function removeSticker(st, grid){
  finishRemove();
  var gone = stkGone = { st: st, at: STICKERS.indexOf(st) };
  STICKERS = STICKERS.filter(function(x){ return x.sid != st.sid; });
  if (grid.isConnected) stickerGrid(grid);
  gone.timer = setTimeout(finishRemove, UNDO_MS);
  toast('Sticker removed.', UNDO_MS, { label: 'Undo', run: function(){
    if (stkGone != gone) return;
    clearTimeout(gone.timer); stkGone = null;
    STICKERS.splice(Math.min(gone.at, STICKERS.length), 0, gone.st);
    redrawStickers();
  } });
}
function finishRemove(){
  var gone = stkGone; if (!gone) return;
  clearTimeout(gone.timer); stkGone = null;
  send_sticker_remove(gone.st.sid, function(r){
    if (r && r.status == 'ok') return;
    STICKERS.splice(Math.min(gone.at, STICKERS.length), 0, gone.st);
    redrawStickers();
    toast('The sticker could not be removed.');
  });
}
window.addEventListener('pagehide', function(){
  var gone = stkGone; if (!gone) return;
  stkGone = null;
  navigator.sendBeacon('../peerchat/sticker_remove', new URLSearchParams({ sid: gone.st.sid }));
});
function sendSticker(st){
  var p = S.peer; if (!p) return;
  var reply = S.bar && S.bar.kind == 'reply' ? S.bar.m.id : '';
  if (reply) closeBar();
  send_send_sticker(p, st.sid, reply, function(r){
    if (!r || r.status != 'ok' || !r.data || !r.data.id) return toast('The sticker could not be sent.');
    if (S.peer == p) { S.msgs.push(r.data); S.jump = true; renderThread(); }
    loadChats();
  });
}
// A picture becomes a sticker: shrunk to 512 px (WebP where the browser can
// write it, else PNG); a small GIF stays as it is so it keeps moving.
function makeSticker(blob){
  var fail = function(e){ toast('That picture could not be added: ' + (e && e.message || e), 5000); };
  var save = function(b, w, h){
    if (b.size > 1048576) return fail('it is over 1 MB even when shrunk');
    var uid = 'st' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    var fd = new FormData(); fd.append('uid', uid); fd.append('offset', '0'); fd.append('chunk', b, 'chunk');
    fetch('../peerchat/upload', { method: 'POST', body: fd, credentials: 'same-origin' }).then(function(r){ return r.json(); }).then(function(r){
      if (!r || r.status != 'ok') throw new Error((r && r.msg) || 'refused');
      send_sticker_add(uid, b.type, w, h, function(a){
        if (!a || a.status != 'ok' || !a.data) return fail((a && a.msg) || 'refused');
        if (STICKERS) STICKERS.unshift(a.data);
        var g = q('.pop.emo .grid'); if (g && popEl && popEl._tab == 'stickers') stickerGrid(g);
        toast('Added to your stickers.', 1800);
      });
    }).catch(fail);
  };
  if (!/^image\//.test(blob.type) || /svg/.test(blob.type)) return fail('stickers are pictures (PNG, WebP, GIF or JPEG)');
  createImageBitmap(blob).then(function(bm){
    if (blob.type == 'image/gif' && blob.size <= 1048576) { var w0 = bm.width, h0 = bm.height; bm.close && bm.close(); return save(blob, w0, h0); }
    var k = Math.min(1, 512 / Math.max(bm.width, bm.height)), w = Math.max(1, Math.round(bm.width * k)), h = Math.max(1, Math.round(bm.height * k));
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(bm, 0, 0, w, h); bm.close && bm.close();
    c.toBlob(function(b){
      if (b && b.type == 'image/webp') return save(b, w, h);
      c.toBlob(function(p){ p ? save(p, w, h) : fail('the browser could not shrink it'); }, 'image/png');
    }, 'image/webp', 0.9);
  }, function(){ fail('the browser could not read it'); });
}
var lastPick = '';
q('.pick-sticker').addEventListener('change', function(){
  var f = this.files && this.files[0]; if (!f) return;
  // one pick, one sticker, even if the browser reports the change twice
  var key = f.name + '/' + f.size + '/' + f.lastModified;
  if (key == lastPick) return;
  lastPick = key; setTimeout(function(){ lastPick = ''; }, 3000);
  makeSticker(f);
});
function stickerFromMessage(m){
  fetch(mediaUrl(m.file.fid), { credentials: 'same-origin' }).then(function(r){ if (!r.ok) throw new Error('not on this device'); return r.blob(); })
    .then(function(b){ makeSticker(b.type ? b : new Blob([b], { type: m.file.type })); }, function(e){ toast('That picture could not be added: ' + e.message); });
}
function stickerBlock(m, f){
  var st = fileState(m, f);
  var w = Math.round((f.w || 160) * Math.min(1, 160 / Math.max(f.w || 160, f.h || 160))), h = Math.round((f.h || 160) * Math.min(1, 160 / Math.max(f.w || 160, f.h || 160)));
  var d = el('div', 'stkm');
  d.style.width = w + 'px'; d.style.height = h + 'px';
  d.dataset.fid = f.fid;
  if (st == 'have') { var img = el('img'); img.alt = 'Sticker'; img.src = mediaUrl(f.fid); d.appendChild(img); }
  else if (st == 'get' || st == 'failed') {
    var b = el('button', 'ph wait'); b.type = 'button'; b.style.width = w + 'px'; b.style.height = h + 'px';
    b.innerHTML = '<span class="pl get"><span>' + ico('dl') + '</span></span>';
    b.title = 'Download the sticker';
    b.addEventListener('click', function(e){ e.stopPropagation(); fetchFile(m); });
    d.appendChild(b);
  }
  return d;
}

function insertText(t){ restoreRange(); document.execCommand('insertText', false, t); saveRange(); fit(); }
input.addEventListener('keyup', saveRange);
input.addEventListener('mouseup', saveRange);
input.addEventListener('blur', saveRange);

// ---- format bar: shows over a selection in the box ----
var fmtEl = null;
function hideFmt(){ if (fmtEl) { fmtEl.remove(); fmtEl = null; } }
function showFmt(mode){
  var s = window.getSelection();
  if (!s.rangeCount || s.isCollapsed || !input.contains(s.anchorNode)) { if (!mode) hideFmt(); return; }
  saveRange();
  hideFmt();
  fmtEl = el('div', 'fmt');
  fmtEl.setAttribute('role', 'toolbar');
  fmtEl.setAttribute('aria-label', 'Formatting');
  if (mode == 'link' || mode == 'date') {
    var box = el('div', 'fin');
    var inp = el('input'), tin = null, go;
    var ok = el('button', 'btn pri', mode == 'link' ? 'Add link' : 'Add date'); ok.type = 'button';
    box.appendChild(inp);
    if (mode == 'link') {
      inp.placeholder = 'https://…'; inp.setAttribute('aria-label', 'Link address');
      go = function(){ addLink(inp.value); };
    }
    else {
      // Two plain fields, no browser date picker (DESIGN.md X.11). What they
      // accept is in docs/guide.md (Format your text, CHAT-62).
      var when = new Date(Date.now() + 864e5); when.setMinutes(0, 0, 0);
      inp.className = 'd'; inp.setAttribute('aria-label', 'Date'); inp.autocomplete = 'off';
      tin = el('input', 't'); tin.setAttribute('aria-label', 'Time'); tin.autocomplete = 'off'; tin.placeholder = '18:00';
      box.appendChild(tin);
      var showDay = function(){ inp.value = inp.dataset.shown = when.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); inp.classList.remove('bad'); };
      var showTime = function(){ tin.value = pad2(when.getHours()) + ':' + pad2(when.getMinutes()); tin.classList.remove('bad'); };
      showDay(); showTime();
      var read = function(){
        var d = inp.value == inp.dataset.shown ? when : parseDay(inp.value), t = parseTime(tin.value);
        inp.classList.toggle('bad', !d); tin.classList.toggle('bad', !t);
        if (!d || !t) return null;
        var r = new Date(d.getFullYear(), d.getMonth(), d.getDate(), t[0], t[1]);
        when = r; return r;
      };
      inp.addEventListener('keydown', function(e){ if (e.key != 'ArrowUp' && e.key != 'ArrowDown') return; e.preventDefault(); read(); when.setDate(when.getDate() + (e.key == 'ArrowUp' ? 1 : -1)); showDay(); });
      tin.addEventListener('keydown', function(e){ if (e.key != 'ArrowUp' && e.key != 'ArrowDown') return; e.preventDefault(); read(); when.setHours(when.getHours() + (e.key == 'ArrowUp' ? 1 : -1)); showDay(); showTime(); });
      go = function(){ var r = read(); if (r) addDate(r.getFullYear() + '-' + pad2(r.getMonth() + 1) + '-' + pad2(r.getDate()) + 'T' + pad2(r.getHours()) + ':' + pad2(r.getMinutes())); };
    }
    box.appendChild(ok); fmtEl.appendChild(box);
    ok.addEventListener('mousedown', function(e){ e.preventDefault(); go(); });
    [inp, tin].forEach(function(f){ if (f) f.addEventListener('keydown', function(e){ if (e.key == 'Enter') { e.preventDefault(); go(); } if (e.key == 'Escape') { e.preventDefault(); e.stopPropagation(); hideFmt(); restoreRange(); } }); });
    setTimeout(function(){ inp.focus(); if (tin) inp.select(); }, 0);
  }
  else {
    fmtEl.innerHTML = '<button class="ib" data-f="b" title="Bold (Ctrl+B)"><b>B</b></button>'
      + '<button class="ib" data-f="i" title="Italic (Ctrl+I)"><i>I</i></button>'
      + '<button class="ib" data-f="u" title="Underline (Ctrl+U)"><u>U</u></button>'
      + '<button class="ib" data-f="s" title="Strikethrough (Ctrl+Shift+X)"><s>S</s></button><span class="div"></span>'
      + '<button class="ib" data-f="quote" title="Quote">' + ico('quote') + '</button>'
      + '<button class="ib" data-f="code" title="Monospace (Ctrl+Shift+M)">' + ico('code') + '</button>'
      + '<button class="ib" data-f="spoiler" title="Spoiler (Ctrl+Shift+P)">' + ico('eyeoff') + '</button><span class="div"></span>'
      + '<button class="ib" data-f="link" title="Link (Ctrl+K)">' + ico('link') + '</button>'
      + '<button class="ib" data-f="date" title="Date">' + ico('cal') + '</button><span class="div"></span>'
      + '<button class="ib" data-f="clear" title="Clear formatting (Ctrl+Shift+N)">' + ico('clear') + '</button>';
    qa('[data-f]', fmtEl).forEach(function(b){
      b.type = 'button';
      b.setAttribute('aria-label', b.title);
      b.addEventListener('mousedown', function(e){ e.preventDefault(); format(b.dataset.f); });
    });
  }
  root.appendChild(fmtEl);
  var rr = root.getBoundingClientRect(), r = savedRange.getBoundingClientRect();
  var x = Math.max(8, Math.min(r.left + r.width / 2 - rr.left - fmtEl.offsetWidth / 2, rr.width - fmtEl.offsetWidth - 8));
  fmtEl.style.left = x + 'px';
  fmtEl.style.top = Math.max(8, r.top - rr.top - fmtEl.offsetHeight - 8) + 'px';
}
document.addEventListener('selectionchange', function(e){
  // the bar's own fields (filling the date ones fires this too) aren't the message box
  if (fmtEl && (fmtEl.contains(document.activeElement) || fmtEl.contains(e.target))) return;
  if (document.activeElement == input) showFmt();
  else if (!fmtEl || !fmtEl.querySelector('input')) hideFmt();
});

function ancestor(node, test){ for (; node && node != input; node = node.parentNode) if (node.nodeType == 1 && test(node)) return node; return null; }
function unwrap(n){ var p = n.parentNode; while (n.firstChild) p.insertBefore(n.firstChild, n); p.removeChild(n); }
function wrapSel(make, test){
  restoreRange();
  var s = window.getSelection(); if (!s.rangeCount) return;
  var r = s.getRangeAt(0);
  var on = ancestor(r.commonAncestorContainer, test);
  if (on) { unwrap(on); }
  else {
    var w = make();
    w.appendChild(r.extractContents());
    qa('*', w).filter(test).forEach(unwrap);
    r.insertNode(w);
    r.selectNodeContents(w);
    s.removeAllRanges(); s.addRange(r);
  }
  saveRange(); fit();
  input.dispatchEvent(new Event('input'));
}
function format(f){
  if (f == 'b' || f == 'i' || f == 'u' || f == 's') {
    restoreRange();
    document.execCommand({ b: 'bold', i: 'italic', u: 'underline', s: 'strikeThrough' }[f]);
    saveRange(); return;
  }
  if (f == 'code') return wrapSel(function(){ return el('code'); }, function(n){ return n.tagName == 'CODE'; });
  if (f == 'quote') return wrapSel(function(){ return el('blockquote'); }, function(n){ return n.tagName == 'BLOCKQUOTE'; });
  if (f == 'spoiler') return wrapSel(function(){ return el('span', 'spoiler'); }, function(n){ return n.classList.contains('spoiler'); });
  if (f == 'link' || f == 'date') return showFmt(f);
  if (f == 'clear') {
    restoreRange();
    var s = window.getSelection(), r = s.getRangeAt(0);
    var t = r.toString();
    r.deleteContents();
    // leave any formatting the selection sat inside
    var n = r.startContainer;
    var inside = ancestor(n.nodeType == 1 ? n : n.parentNode, function(x){ return !!fmtOf(x); });
    if (inside) { r.setStartAfter(inside); r.collapse(true); }
    var tn = document.createTextNode(t);
    r.insertNode(tn);
    r.selectNodeContents(tn); s.removeAllRanges(); s.addRange(r);
    saveRange(); fit(); hideFmt();
  }
}
function addLink(u){
  u = u.trim();
  if (u && !/^(https?:|mailto:)/i.test(u)) u = (/^[^\s@]+@[^\s@]+$/.test(u) ? 'mailto:' : 'https://') + u;
  hideFmt();
  if (!u) return restoreRange();
  wrapSel(function(){ var a = el('a'); a.href = u; return a; }, function(n){ return n.tagName == 'A'; });
}
function pad2(n){ return (n < 10 ? '0' : '') + n; }
// A typed date, or null (the formats: docs/guide.md, CHAT-62).
function parseDay(v){
  v = (v || '').trim().toLowerCase().replace(/,/g, ' ');
  var now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  var rel = { today: 0, tomorrow: 1, yesterday: -1 }[v];
  if (rel != null) return new Date(today.getFullYear(), today.getMonth(), today.getDate() + rel);
  var y, m, d, x;
  if ((x = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v))) { y = +x[1]; m = +x[2] - 1; d = +x[3]; }
  else if ((x = /^(\d{1,2})\.(\d{1,2})\.?(\d{2,4})?$/.exec(v))) { d = +x[1]; m = +x[2] - 1; y = x[3] ? +x[3] : null; }
  else {
    var words = v.match(/\p{L}+/gu) || [], nums = (v.match(/\d+/g) || []).map(Number);
    m = -1;
    words.forEach(function(w){ for (var i = 0; i < 12 && m < 0; i++) MONTHS[i].forEach(function(n){ if (m < 0 && w.length >= 3 && n.indexOf(w.slice(0, 3)) == 0) m = i; }); });
    nums.forEach(function(n){ if (n > 31) y = n; else if (d == null) d = n; });
    if (m < 0 || d == null) return null;
  }
  if (y != null && y < 100) y += 2000;
  var r = new Date(y == null ? today.getFullYear() : y, m, d);
  if (r.getMonth() != m || r.getDate() != d) return null;
  if (y == null && r < today) r.setFullYear(r.getFullYear() + 1);
  return r;
}
var MONTHS = (function(){
  var out = [];
  for (var i = 0; i < 12; i++) out.push([undefined, 'en'].map(function(l){ return new Date(2026, i, 1).toLocaleString(l, { month: 'long' }).toLowerCase(); }));
  return out;
})();
// A typed time as [hours, minutes], or null (docs/guide.md, CHAT-62).
function parseTime(v){
  var x = /^(\d{1,2})(?::?(\d{2}))?\s*([ap])?\.?m?\.?$/.exec((v || '').trim().toLowerCase());
  if (!x) return null;
  var h = +x[1], mi = x[2] ? +x[2] : 0;
  if (x[3]) { if (h < 1 || h > 12) return null; h = h % 12 + (x[3] == 'p' ? 12 : 0); }
  return h < 24 && mi < 60 ? [h, mi] : null;
}
function addDate(v){
  hideFmt();
  var d = new Date(v);
  if (!v || isNaN(d)) return restoreRange();
  restoreRange();
  var s = window.getSelection(), r = s.getRangeAt(0);
  var chip = el('span', 'datechip');
  chip.contentEditable = 'false';
  chip.dataset.d = d.getTime();
  chip.innerHTML = ico('cal');
  chip.appendChild(document.createTextNode(fmtDate(d.getTime())));
  r.deleteContents();
  r.insertNode(chip);
  r.setStartAfter(chip); r.collapse(true);
  var sp = document.createTextNode(' '); r.insertNode(sp); r.setStartAfter(sp); r.collapse(true);
  s.removeAllRanges(); s.addRange(r);
  saveRange(); fit();
}

input.addEventListener('keydown', function(e){
  var k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
  if (mod && e.shiftKey && k == 'x') { e.preventDefault(); format('s'); return; }
  if (mod && e.shiftKey && k == 'm') { e.preventDefault(); format('code'); return; }
  if (mod && e.shiftKey && k == 'p') { e.preventDefault(); format('spoiler'); return; }
  if (mod && e.shiftKey && k == 'n') { e.preventDefault(); format('clear'); return; }
  if (mod && !e.shiftKey && k == 'k') { e.preventDefault(); if (!window.getSelection().isCollapsed) format('link'); return; }
  if (e.key == 'Escape' && S.bar) { e.preventDefault(); e.stopPropagation(); closeBar(); return; }
  if (e.key == 'ArrowUp' && isEmpty() && !S.bar) {
    var mine = S.msgs.filter(function(m){ return m.me && !m.file; }).pop();
    if (mine) { e.preventDefault(); startEdit(mine); }
    return;
  }
  if (e.key != 'Enter' || e.isComposing) return;
  var send = enterSends() ? !e.shiftKey && !e.ctrlKey && !e.metaKey : (e.ctrlKey || e.metaKey);
  e.preventDefault();
  if (send) submit();
  else document.execCommand('insertLineBreak');
});
q('.comp').addEventListener('submit', function(e){ e.preventDefault(); submit(); });

// ---- reply / edit bar ----
function setBar(kind, m){
  S.bar = { kind: kind, m: m };
  var bar = q('.cbar'), c = current();
  bar.hidden = false;
  q('.cbar-ic use').setAttribute('href', '#pc-i-' + (kind == 'edit' ? 'edit' : 'reply'));
  var rq = q('.rq', bar);
  rq.className = 'rq ' + (kind == 'edit' ? 'mode' : hue(m.me ? S.me : S.peer));
  q('.n', rq).textContent = kind == 'edit' ? 'Editing' : 'Reply to ' + (m.me ? 'yourself' : (c ? c.name : ''));
  q('.q', rq).textContent = plain(m);
}
function closeBar(){
  var was = S.bar;
  S.bar = null;
  q('.cbar').hidden = true;
  if (was && was.kind == 'edit') { input.innerHTML = ''; fit(); }
}
function startReply(m){ if (S.bar && S.bar.kind == 'edit') closeBar(); setBar('reply', m); input.focus(); }
function startEdit(m){
  setBar('edit', m);
  input.innerHTML = '';
  renderEnts(input, m.text, m.ents, { edit: true });
  fit();
  input.focus();
  var r = document.createRange(); r.selectNodeContents(input); r.collapse(false);
  var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  saveRange();
}

function submit(){
  var v = serialize(input), p = S.peer, bar = S.bar;
  if (!v.text || !p) return;
  var keep = input.innerHTML;
  input.innerHTML = ''; savedRange = null;
  closeBar(); fit(); hideFmt();
  var back = function(r){
    if (S.peer == p && isEmpty()) { input.innerHTML = keep; fit(); if (bar) setBar(bar.kind, bar.m); }
    toast('That message could not be saved: ' + ((r && (r.msg || (r.data && r.data.msg))) || 'unknown error'), 5000);
  };
  if (bar && bar.kind == 'edit') {
    if (v.text == bar.m.text && JSON.stringify(v.ents) == JSON.stringify(bar.m.ents || [])) return;
    return send_edit(p, bar.m.id, v.text, v.ents, function(r){
      if (!r || r.status != 'ok' || !r.data || !r.data.id) return back(r);
      if (S.peer == p) replaceMsg(r.data);
      loadChats();
    });
  }
  send_post(p, v.text, v.ents, bar ? bar.m.id : '', function(r){
    var m = r && r.status == 'ok' && r.data && r.data.id ? r.data : null;
    if (!m) return back(r);
    if (S.peer == p) { S.msgs.push(m); S.jump = true; renderThread(); }
    loadChats();
  });
}

function replaceMsg(m){
  for (var i = 0; i < S.msgs.length; i++) if (S.msgs[i].id == m.id && !!S.msgs[i].me == !!m.me) { S.msgs[i] = m; break; }
  renderThread();
}

// ---- sending files: pick, drop or paste; a sheet asks for a caption ----
function kindOf(file){ return /^image\/(png|jpe?g|gif|webp|avif|bmp)$/i.test(file.type) ? 'photo' : /^video\//.test(file.type) ? 'video' : 'file'; }
function measure(file, cb){
  var k = kindOf(file);
  if (k == 'photo' && window.createImageBitmap) return createImageBitmap(file).then(function(b){ cb({ w: b.width, h: b.height }); b.close && b.close(); }, function(){ cb({}); });
  if (k == 'video') {
    var v = document.createElement('video'), u = URL.createObjectURL(file), done = false;
    var fin = function(o){ if (done) return; done = true; URL.revokeObjectURL(u); cb(o); };
    v.preload = 'metadata'; v.muted = true;
    v.onloadedmetadata = function(){ fin({ w: v.videoWidth, h: v.videoHeight, dur: Math.round(v.duration * 1000) || 0 }); };
    v.onerror = function(){ fin({}); };
    setTimeout(function(){ fin({}); }, 4000);
    v.src = u; return;
  }
  cb({});
}
function sheet(files, at){
  files = Array.prototype.slice.call(files || []).filter(function(f){ return f.size > 0; });
  if (!files.length || !S.peer) return;
  var big = files.filter(function(f){ return f.size > 2 * 1073741824; });
  if (big.length) { toast(big[0].name + ' is over 2 GB, the limit for one file.', 5000); return; }
  var p = openPop('<div class="ttl">Send ' + (files.length == 1 ? 'a file' : files.length + ' files') + ' to ' + esc(current().name) + '</div><div class="items"></div>'
    + '<div class="cap"><input placeholder="Add a caption" aria-label="Caption"></div>'
    + '<div class="row2"><button class="btn quiet" data-s="no" type="button">Cancel</button><button class="btn pri" data-s="go" type="button">Send</button></div>', at || q('.comp'), 'sheet', { above: true, role: 'dialog' });
  var items = q('.items', p);
  files.forEach(function(f){
    var it = el('div', 'it'), th = el('span', 'th');
    if (kindOf(f) == 'photo') { var u = URL.createObjectURL(f); th.style.backgroundImage = 'url("' + u + '")'; setTimeout(function(){ URL.revokeObjectURL(u); }, 60000); }
    else { th.className = 'fic'; th.style.setProperty('--fc', 'var(' + (EXT_HUE[extOf(f.name)] || '--f-css') + ')'); th.textContent = kindOf(f) == 'video' ? '▶' : extOf(f.name).slice(0, 4); }
    it.appendChild(th);
    var mid = el('div', 'fmid'); mid.appendChild(el('div', 'fn', f.name)); mid.appendChild(el('div', 'fs', human(f.size))); it.appendChild(mid);
    items.appendChild(it);
  });
  var cap = q('.cap input', p);
  cap.value = serialize(input).text;
  var go = function(){ var t = cap.value.trim(); closePop(); if (t && t == serialize(input).text) { input.innerHTML = ''; fit(); } sendFiles(files, t); };
  q('[data-s=go]', p).addEventListener('click', go);
  q('[data-s=no]', p).addEventListener('click', closePop);
  cap.addEventListener('keydown', function(e){ if (e.key == 'Enter') { e.preventDefault(); go(); } if (e.key == 'Escape') { e.stopPropagation(); closePop(); } });
  setTimeout(function(){ cap.focus(); }, 0);
}
function sendFiles(files, caption){
  var reply = S.bar && S.bar.kind == 'reply' ? S.bar.m.id : '';
  if (reply) closeBar();
  files.forEach(function(file, i){
    var u = { lid: 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10), peer: S.peer, file: file, name: file.name, size: file.size, done: 0, kind: kindOf(file), caption: i == 0 ? caption : '', reply: i == 0 ? reply : '' };
    S.uploads.push(u);
    measure(file, function(meta){ u.meta = meta; upload(u); });
  });
  S.jump = true; renderThread();
}
function uploadEl(u){
  var b = el('div', 'msg me att pending' + (u.caption ? ' cap' : ''));
  b.dataset.lid = u.lid;
  var row = el('div', 'file');
  var ic = el('button', 'fic'); ic.type = 'button'; ic.title = 'Cancel'; ic.setAttribute('aria-label', 'Cancel sending ' + u.name);
  ic.style.setProperty('--fc', 'var(--panel-3)'); ic.innerHTML = '<span class="dl on">' + ico('x') + '</span>';
  ic.addEventListener('click', function(){ u.cancel = true; S.uploads = S.uploads.filter(function(x){ return x != u; }); renderThread(); });
  row.appendChild(ic);
  var mid = el('div', 'fmid');
  mid.appendChild(el('div', 'fn', u.label || u.name));
  mid.appendChild(el('div', 'fs', u.error ? u.error : human(u.done) + ' of ' + human(u.size)));
  mid.appendChild(progressBar(u.size ? u.done / u.size : 0));
  row.appendChild(mid);
  b.appendChild(row);
  if (u.caption) { var t = el('div', 'txt'); t.textContent = u.caption; b.appendChild(t); }
  return b;
}
function upBar(u){
  var n = q('.thread [data-lid="' + u.lid + '"]'); if (!n) return;
  q('.bar i', n).style.width = Math.round((u.size ? u.done / u.size : 0) * 100) + '%';
  q('.fs', n).textContent = u.error || human(u.done) + ' of ' + human(u.size);
}
var CHUNK = 4 * 1048576;
function upload(u){
  var uid = u.lid + 'x';
  var next = function(off){
    if (u.cancel) return;
    if (off >= u.size && u.size > 0) return finish();
    var fd = new FormData();
    fd.append('uid', uid); fd.append('offset', String(off));
    fd.append('chunk', u.file.slice(off, off + CHUNK), 'chunk');
    fetch('../peerchat/upload', { method: 'POST', body: fd, credentials: 'same-origin' }).then(function(r){ return r.json(); }).then(function(r){
      if (!r || r.status != 'ok' || !r.data) throw new Error((r && r.msg) || 'upload refused');
      u.done = r.data.size; upBar(u); next(u.done);
    }).catch(function(e){ u.error = 'Could not send: ' + e.message; upBar(u); });
  };
  var finish = function(){
    var meta = u.meta || {}, f = { name: u.name, size: u.size, type: u.file.type || 'application/octet-stream', kind: u.kind };
    ['w', 'h', 'dur'].forEach(function(k){ if (meta[k]) f[k] = meta[k]; });
    if (u.wave) f.wave = u.wave;
    send_attach(u.peer, uid, f, u.caption || '', [], u.reply || '', function(r){
      if (!r || r.status != 'ok' || !r.data || !r.data.id) { u.error = 'Could not send: ' + ((r && r.msg) || 'refused'); upBar(u); return; }
      S.uploads = S.uploads.filter(function(x){ return x != u; });
      if (S.peer == u.peer) { S.msgs.push(r.data); S.jump = true; renderThread(); }
      loadChats();
    });
  };
  next(0);
}
function attachMenu(at){
  var p = openPop('<button class="mi" data-k="media">' + ico('image') + 'Photo or video</button><button class="mi" data-k="file">' + ico('file') + 'File</button>', at, '', { above: true });
  qa('[data-k]', p).forEach(function(b){ b.addEventListener('click', function(){ closePop(); var i = q(b.dataset.k == 'media' ? '.pick-media' : '.pick-file'); i.value = ''; i.click(); }); });
}
qa('.pick-media, .pick-file').forEach(function(i){ i.addEventListener('change', function(){ sheet(i.files); }); });
input.addEventListener('paste', function(e){
  var files = e.clipboardData && e.clipboardData.files;
  if (files && files.length) { e.preventDefault(); e.stopImmediatePropagation(); sheet(files); }
}, true);
(function(){
  var main = q('.main'), depth = 0, ov = null;
  var hasFiles = function(e){ return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0; };
  main.addEventListener('dragenter', function(e){ if (!hasFiles(e) || !S.peer) return; depth++; if (!ov) { ov = el('div', 'drop', 'Drop to send to ' + current().name); main.appendChild(ov); } });
  main.addEventListener('dragover', function(e){ if (hasFiles(e) && S.peer) e.preventDefault(); });
  main.addEventListener('dragleave', function(e){ if (!hasFiles(e)) return; if (--depth <= 0 && ov) { ov.remove(); ov = null; depth = 0; } });
  main.addEventListener('drop', function(e){ if (!hasFiles(e)) return; e.preventDefault(); depth = 0; if (ov) { ov.remove(); ov = null; } sheet(e.dataTransfer.files); });
})();

// ---- voice and video messages: hold the mic to record, click it to switch ----
var REC = null, micMode = store('micMode') || 'mic';
function setMicIcon(){
  var b = q('.mic');
  q('use', b).setAttribute('href', '#pc-i-' + (micMode == 'mic' ? 'mic' : 'cam'));
  b.title = micMode == 'mic' ? 'Voice message: hold to record · click to switch to video' : 'Video message: hold to record · click to switch to voice';
  b.setAttribute('aria-label', micMode == 'mic' ? 'Record a voice message' : 'Record a video message');
}
function pickType(video){
  var c = video ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'] : ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm'];
  for (var i = 0; i < c.length; i++) if (window.MediaRecorder && MediaRecorder.isTypeSupported(c[i])) return c[i];
  return '';
}
function startRec(){
  if (REC || !S.peer) return;
  if (!navigator.mediaDevices || !window.MediaRecorder) {
    toast(window.isSecureContext ? 'This browser cannot record.' : 'Recording needs a secure page (https or this device itself). Open Peerchat that way to record.', 6000);
    return;
  }
  var video = micMode == 'cam';
  REC = { video: video, chunks: [], levels: [], t0: 0, cancelled: false, starting: true, peer: S.peer };
  var rec = REC;
  navigator.mediaDevices.getUserMedia(video ? { audio: true, video: { width: { ideal: 480 }, height: { ideal: 480 }, facingMode: 'user' } } : { audio: true }).then(function(stream){
    if (rec.cancelled || REC != rec) { stream.getTracks().forEach(function(t){ t.stop(); }); return; }
    rec.stream = stream;
    var type = pickType(video);
    rec.mr = type ? new MediaRecorder(stream, { mimeType: type }) : new MediaRecorder(stream);
    rec.type = (rec.mr.mimeType || type || (video ? 'video/webm' : 'audio/webm')).split(';')[0];
    rec.mr.ondataavailable = function(e){ if (e.data && e.data.size) rec.chunks.push(e.data); };
    rec.mr.onstop = function(){ finishRec(rec); };
    rec.mr.start(250);
    rec.t0 = Date.now();
    rec.starting = false;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      rec.ac = new AC(); var src = rec.ac.createMediaStreamSource(stream); rec.an = rec.ac.createAnalyser(); rec.an.fftSize = 512; src.connect(rec.an);
      rec.buf = new Uint8Array(rec.an.fftSize);
    } catch (e) {}
    if (video) {
      var pv = el('div', 'camprev'), v = el('video'); v.muted = true; v.playsInline = true; v.autoplay = true; v.srcObject = stream; pv.appendChild(v);
      pv.insertAdjacentHTML('beforeend', '<svg class="ring" viewBox="0 0 100 100"><circle cx="50" cy="50" r="48.5" fill="none" stroke="var(--danger)" stroke-width="3" stroke-dasharray="304.7" stroke-dashoffset="304.7"/></svg>'); // design-ok: a progress ring, not an icon
      root.appendChild(pv); rec.preview = pv;
    }
    q('.cmp').hidden = true; q('.rec').hidden = false; q('.mic').classList.add('live'); q('.mic').hidden = false;
    q('.rec .hint').textContent = rec.held ? 'Release to send · Esc cancels' : 'Click the button to send · Esc cancels';
    rec.iv = setInterval(function(){ recTick(rec); }, 100);
  }, function(err){
    REC = null; fit();
    toast(err && err.name == 'NotAllowedError' ? 'Peerchat may not use the ' + (video ? 'camera' : 'microphone') + '. Allow it in the browser and try again.' : 'No ' + (video ? 'camera' : 'microphone') + ' could be opened.', 6000);
  });
}
function recTick(rec){
  var ms = Date.now() - rec.t0;
  q('.rec .t').textContent = dur(ms);
  if (rec.an) {
    rec.an.getByteTimeDomainData(rec.buf);
    var peak = 0; for (var i = 0; i < rec.buf.length; i++) peak = Math.max(peak, Math.abs(rec.buf[i] - 128));
    var lv = Math.min(1, peak / 64); rec.levels.push(lv);
    var w = q('.rec .wave'), bar = el('i'); bar.style.height = Math.max(3, Math.round(4 + lv * 22)) + 'px'; w.appendChild(bar);
    while (w.children.length > 120) w.removeChild(w.firstChild);
  }
  if (rec.preview) q('circle', rec.preview).setAttribute('stroke-dashoffset', String(304.7 * (1 - Math.min(1, ms / 60000))));
  if (ms >= (rec.video ? 60000 : 15 * 60000)) stopRec(true);
}
function stopRec(send){
  var rec = REC; if (!rec) return;
  rec.cancelled = !send;
  if (rec.starting) { REC = null; fit(); return; }
  if (Date.now() - rec.t0 < 700 && send) { rec.cancelled = true; toast('Hold the button to record.', 2000); }
  rec.dur = Date.now() - rec.t0;
  clearInterval(rec.iv);
  try { rec.mr.state != 'inactive' && rec.mr.stop(); } catch (e) { finishRec(rec); }
}
function finishRec(rec){
  if (rec.done) return; rec.done = true;
  if (rec.stream) rec.stream.getTracks().forEach(function(t){ t.stop(); });
  if (rec.ac) try { rec.ac.close(); } catch (e) {}
  if (rec.preview) rec.preview.remove();
  if (REC == rec) REC = null;
  q('.rec').hidden = true; q('.rec .wave').textContent = ''; q('.mic').classList.remove('live');
  fit();
  if (rec.cancelled || !rec.chunks.length) return;
  var blob = new Blob(rec.chunks, { type: rec.type });
  var ext = /mp4/.test(rec.type) ? (rec.video ? 'mp4' : 'm4a') : /ogg/.test(rec.type) ? 'ogg' : 'webm';
  var file = new File([blob], (rec.video ? 'video-message.' : 'voice-message.') + ext, { type: rec.type });
  // levels squeezed to 40 letters a-z: the waveform both sides draw
  var lv = rec.levels, wave = '';
  for (var i = 0; i < 40 && lv.length; i++) { var a = Math.floor(i * lv.length / 40), b = Math.max(a + 1, Math.floor((i + 1) * lv.length / 40)), m = 0; for (var j = a; j < b; j++) m = Math.max(m, lv[j] || 0); wave += String.fromCharCode(97 + Math.round(m * 25)); }
  var u = { lid: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), peer: rec.peer, file: file, name: file.name, label: rec.video ? 'Video message' : 'Voice message', size: file.size, done: 0, kind: rec.video ? 'round' : 'voice', caption: '', reply: S.bar && S.bar.kind == 'reply' ? S.bar.m.id : '', meta: { dur: rec.dur }, wave: wave };
  if (u.reply) closeBar();
  S.uploads.push(u); S.jump = true; renderThread();
  upload(u);
}
(function(){
  var b = q('.mic'), holdTo = null;
  setMicIcon();
  var down = function(e){
    if (e.type == 'keydown' && e.key != ' ' && e.key != 'Enter') return;
    if (e.type == 'keydown' && e.repeat) return;
    e.preventDefault();
    if (REC && !REC.held) { stopRec(true); return; }  // click-to-record: the second click sends
    holdTo = setTimeout(function(){ holdTo = null; startRec(); if (REC) REC.held = true; }, 250);
  };
  var up = function(e){
    if (e.type == 'keyup' && e.key != ' ' && e.key != 'Enter') return;
    if (holdTo) { clearTimeout(holdTo); holdTo = null; micMode = micMode == 'mic' ? 'cam' : 'mic'; store('micMode', micMode); setMicIcon(); toast(micMode == 'mic' ? 'Voice messages: hold to record.' : 'Video messages: hold to record.', 1800); return; }
    if (REC && REC.held) stopRec(true);
  };
  b.addEventListener('pointerdown', down);
  b.addEventListener('keydown', down);
  document.addEventListener('pointerup', function(e){ if (holdTo || (REC && REC.held)) up(e); });
  b.addEventListener('keyup', up);
  b.addEventListener('contextmenu', function(e){ e.preventDefault(); });
  document.addEventListener('keydown', function(e){ if (e.key == 'Escape' && REC) { e.stopPropagation(); stopRec(false); } }, true);
})();

// ---- viewer: a photo or video, full size ----
function viewer(m){
  var f = m.file, c = current();
  var v = el('div', 'viewer');
  v.setAttribute('role', 'dialog'); v.setAttribute('aria-label', f.name);
  v.innerHTML = '<div class="vh"><b></b><span class="when"></span><div class="r"><button class="ib" data-v="dl" title="Save" aria-label="Save">' + ico('dl') + '</button><button class="ib" data-v="x" title="Close (Esc)" aria-label="Close">' + ico('x') + '</button></div></div><div class="vb"></div>';
  q('b', v).textContent = m.me ? 'You' : c ? c.name : '';
  q('.when', v).textContent = new Date(m.time).toLocaleString() + ' · ' + f.name;
  var media;
  if (f.kind == 'photo') { media = el('img'); media.alt = f.name; }
  else { media = el('video'); media.controls = true; media.autoplay = true; }
  media.src = mediaUrl(f.fid);
  q('.vb', v).appendChild(media);
  var close = function(){ v.remove(); document.removeEventListener('keydown', key, true); };
  var key = function(e){ if (e.key == 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', key, true);
  q('[data-v=x]', v).addEventListener('click', close);
  q('[data-v=dl]', v).addEventListener('click', function(){ saveFile(f); });
  q('.vb', v).addEventListener('click', function(e){ if (e.target == this) close(); });
  root.appendChild(v);
}

// ---- message menu: right-click a message, or its ⌄ ----
var QUICK = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
function myReaction(m){ var x = (m.rx || []).filter(function(x){ return x.me; })[0]; return x ? x.e : ''; }
function react(m, e){
  closePop();
  send_react(S.peer, m.id, e, function(r){
    if (r && r.status == 'ok' && r.data && r.data.id) replaceMsg(r.data);
    else toast('That reaction could not be saved.');
  });
}
function olderNote(){
  var c = current();
  return c && c.v == 1 ? '<div class="note">' + esc(c.name) + ' has an older Peerchat. They get it once they update.</div>' : '';
}
function msgMenu(m, at, msgBox){
  var mine = myReaction(m);
  var p = openPop('<div class="react">' + QUICK.map(function(e){ return '<button type="button" data-e="' + e + '" class="' + (mine == e ? 'mine' : '') + '" title="' + (mine == e ? 'Take your reaction back' : 'React with ' + e) + '">' + e + '</button>'; }).join('')
    + '<button type="button" class="more" data-act-m="more" title="More reactions" aria-label="More reactions">' + ico('chev', 's') + '</button></div>'
    + '<button class="mi" data-act-m="reply">' + ico('reply') + 'Reply</button>'
    + (m.me && !m.file ? '<button class="mi" data-act-m="edit">' + ico('edit') + 'Edit</button>' : '')
    + (m.text ? '<button class="mi" data-act-m="copy">' + ico('copy') + 'Copy text</button>' : '')
    + (m.file && m.have && (m.file.kind == 'sticker' || m.file.kind == 'photo') ? '<button class="mi" data-act-m="sticker">' + ico('smile') + 'Add to stickers</button>' : '')
    + (m.file && m.have ? '<button class="mi" data-act-m="save">' + ico('dl') + 'Save file</button><button class="mi" data-act-m="unfile">' + ico('unfile') + 'Delete file from this device</button>' : '')
    + '<div class="hr"></div>'
    + '<button class="mi dng" data-act-m="delete">' + ico('trash') + 'Delete…</button>', at, '', { mid: m.id });
  qa('[data-e]', p).forEach(function(b){ b.addEventListener('click', function(){ react(m, b.dataset.e == mine ? '' : b.dataset.e); }); });
  qa('[data-act-m]', p).forEach(function(b){
    b.addEventListener('click', function(){
      var a = b.dataset.actM;
      if (a == 'more') return reactPicker(m, at);
      closePop();
      if (a == 'reply') startReply(m);
      else if (a == 'edit') startEdit(m);
      else if (a == 'copy') copyText(m.text);
      else if (a == 'save') saveFile(m.file);
      else if (a == 'sticker') stickerFromMessage(m);
      else if (a == 'unfile') send_unfile(S.peer, m.id, function(r){ if (r && r.status == 'ok' && r.data && r.data.id) replaceMsg(r.data); else toast('The file could not be deleted.'); });
      else if (a == 'delete') delMenu(m, at);
    });
  });
}
function reactPicker(m, at){
  var mine = myReaction(m);
  emojiPicker(at, function(e){ react(m, e == mine ? '' : e); }, { title: 'Choose a reaction', mine: mine, quick: QUICK, mid: m.id });
}
function delMenu(m, at){
  var c = current(), name = c ? c.name : 'them';
  var p = openPop('<div class="ttl">Delete this message?</div>'
    + '<button class="mi" data-d="me">' + ico('trash') + 'Delete for me</button>'
    + '<button class="mi dng" data-d="all">' + ico('trash') + 'Delete for me and ask ' + esc(name) + ' to delete it</button>'
    + '<div class="note">' + esc(name) + '’s Peerchat honors the request, but it can’t undo a copy or screenshot they already made.</div>' + olderNote(), at, '', { mid: m.id });
  qa('[data-d]', p).forEach(function(b){
    b.addEventListener('click', function(){
      closePop();
      send_delete(S.peer, [m.id], b.dataset.d == 'all', function(r){
        if (!r || r.status != 'ok') return toast('That message could not be deleted.');
        S.msgs = S.msgs.filter(function(x){ return !(x.id == m.id && !!x.me == !!m.me); });
        renderThread(); loadChats();
      });
    });
  });
}
function copyText(t){
  var done = function(){ toast('Copied.', 1600); };
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t).then(done, function(){ fallbackCopy(t); done(); });
  fallbackCopy(t); done();
}
function fallbackCopy(t){
  var a = el('textarea'); a.value = t; a.style.position = 'fixed'; a.style.opacity = '0';
  document.body.appendChild(a); a.select(); try { document.execCommand('copy'); } catch (e) {} a.remove();
}

// ---- keyboard: / searches all chats, Esc closes the top layer ----
// "/" is caught before the kit's own "/" (which opens Newbound search on a page
// without ui.pagefind), so it still goes to Search all chats (CHAT-48).
window.addEventListener('keydown', function(e){
  var a = document.activeElement, typing = a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable);
  if (e.key != '/' || typing || e.ctrlKey || e.metaKey || e.altKey || root.hidden || q('.body').hidden) return;
  e.preventDefault(); e.stopPropagation();
  q('.q').focus();
}, true);
document.addEventListener('keydown', function(e){
  if (e.key == 'Escape') {
    if (e.defaultPrevented || document.querySelector('.nb-pop, .nb-drawer') || (e.target.closest && e.target.closest('.nb-hdr, .nb-hdr-tabrow, .nb-slot, .nb-toast, .nb-tmenu'))) return;
    if (popEl) { closePop(); return; }
    if (S.find) { closeFind(); return; }
    if (S.bar) { closeBar(); return; }
    if (!q('.drawer').hidden) { closeDrawer(); return; }
  }
});

// ---- live updates: events when the websocket is up, a slow poll regardless ----
function subscribe(){
  if (typeof SOCK == 'undefined' || !SOCK || SOCK.readyState != 1) return setTimeout(subscribe, 500);
  subscribe_event('peerchat', 'MESSAGE', function(d){
    if (d && d.peer == S.peer) { loadThread(); if (!q('.drawer').hidden) loadAll(); }
    loadChats();
  });
  subscribe_event('peer', 'UPDATE', loadChats);
}

// The page is on the kit (app.ui, app:header): it starts once app.ui is in, and
// app.ui calls uiReady once the header and its alerts ask are in (kit v5), so
// nothing jumps. On an older Newbound, whose app.ui lacks what Peerchat uses
// (kit v5), it says so, with Peers (where Newbound is updated) and All apps one
// click away.
function tooOld(){
  if (ME.querySelector('.pc-old')) return;
  root.hidden = true;
  var d = document.createElement('div');
  d.className = 'pc-old';
  d.setAttribute('role', 'alert');
  d.innerHTML = '<h1>Peerchat</h1><p>This app needs a newer Newbound on this device. Update Newbound in Peers.</p>'
    + '<p><a href="../peer/index.html">Open Peers</a> · <a href="../app/index.html">All apps</a></p>';
  ME.appendChild(d);
}
// A Newbound so old that its app.ui never calls uiReady: say so after 8 s
// rather than leave the page empty (and start anyway if it comes later).
me.ready = function(){ setTimeout(function(){ if (!UI) tooOld(); }, 8000); };
me.uiReady = function(ui){
  if (UI) return;
  UI = ui;
  if (!(ui.version >= 5)) { tooOld(); return; }
  start(ui);
};

// ---- ? opens Peerchat's help on the right (#help), like Applications: the
// guide will show there, inside Newbound and offline (§X.13) ----
var helpDrawer = null;
function openHelp(){
  if (helpDrawer) return;
  var body = document.createElement('p');
  body.textContent = 'Product and technical documentation will show here. It’s a work in progress.';
  var d = UI.drawer({ title: 'Peerchat help', body: body, from: hdrBtn('help'), onClose: function(){
    if (helpDrawer === d) helpDrawer = null;
    if (location.hash == '#help') history.replaceState(null, '', location.pathname + location.search);
  } });
  if (!d) return;
  helpDrawer = d;
  if (location.hash != '#help') history.replaceState(null, '', location.pathname + location.search + '#help');
}

function start(ui){
  var old = ME.querySelector('.pc-old'); if (old) old.remove();
  root.hidden = false;
  q('.body').hidden = false;
  // the header: ⚙, ? (#help), and "Peerchat" (or "Marc" on a phone in chat info) the way back
  ME.addEventListener('nb-header-settings', function(){ closePop(); settingsPop(hdrBtn('settings')); });
  ME.addEventListener('nb-header-title', function(){ if (S.peer) back(); });
  ME.addEventListener('nb-header-step', function(e){ if (e.detail && e.detail.index === 0 && !q('.drawer').hidden) closeDrawer(); });
  ME.addEventListener('click', function(e){
    var h = e.target.closest && e.target.closest('.nb-hdr a[aria-label="Help"]');
    if (!h) return;
    e.preventDefault();
    if (helpDrawer) helpDrawer.close(); else openHelp();
  });
  ui.route(function(a){
    if (a.help) openHelp();
    else if (helpDrawer) helpDrawer.close();
  });
  ui.phone.addEventListener('change', renderPath);
  // after the connection bar's "Back online." (app:header) the list loads what it missed
  document.addEventListener('nb-refresh', function(){ loadChats(); if (S.peer) loadThread(); });
  // this device's peer id: its own colour in reply quotes
  json('../peer/info', '', function(r){ if (r && r.status == 'ok' && r.data && r.data.uuid) { S.me = r.data.uuid; if (S.peer) renderThread(); } });
  loadChats();
  subscribe();
  checkCalls();
  setInterval(loadChats, 15000);
  setInterval(syncClaim, 2000);
  setInterval(function(){
    if (!S.peer || !S.msgs.some(function(m){ return m.ttl; })) return;
    if (S.msgs.some(function(m){ return m.ttl && m.time + m.ttl * 1000 <= Date.now(); })) loadThread();
    else qa('.thread .meta .ttl').forEach(function(t){ var b = t.closest('.msg'), m = b && find(b.dataset.id, !!b.dataset.me); if (m) t.lastChild.data = left(m); });
  }, 5000);
  // A link to one chat (an alert's): peerchat/index.html#<peer id>
  var h = location.hash.replace(/^#/, '');
  if (/^[0-9a-fA-F-]{36}$/.test(h)) open(h);
};
