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
var S = { chats: [], peer: null, msgs: [], hits: null, query: '', calls: false, find: null, spoiled: {}, bar: null };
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
function find(id, me){ for (var i = 0; i < S.msgs.length; i++) if (S.msgs[i].id == id && (me == null || !!S.msgs[i].me == !!me)) return S.msgs[i]; return null; }
function plain(m){ return (m.text || '').replace(/\s+/g, ' ').trim(); }
function replyQuote(r){
  var t = find(r.id, r.me), c = current();
  var q = el('button', 'rq' + (t ? '' : ' gone'));
  q.type = 'button';
  q.style.setProperty('--hue', r.me ? 'var(--accent)' : hue(S.peer));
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
function msgEl(m){
  var b = el('div', 'msg');
  b.dataset.id = m.id;
  b.dataset.me = m.me ? '1' : '';
  if (m.me) b.classList.add('me');
  if (m.me && !m.sent) b.classList.add('pending');
  var big = !m.reply && !(m.ents && m.ents.length) && bigEmoji(m.text);
  if (big) b.classList.add('big');
  if (m.reply) b.appendChild(replyQuote(m.reply));
  var t = el('div', 'txt');
  if (big) t.textContent = m.text.trim(); else renderEnts(t, m.text, m.ents);
  if (S.spoiled[m.id]) qa('.spoiler', t).forEach(function(x){ x.classList.add('open'); });
  var meta = el('span', 'meta');
  if (m.edited) meta.appendChild(el('span', 'ed', 'edited'));
  meta.appendChild(el('span', '', clock(m.time)));
  if (m.me) {
    meta.insertAdjacentHTML('beforeend', m.sent ? '<span class="tick" title="Delivered">' + ico('check', 's') + '</span>' : '<span title="Waiting to be delivered">' + ico('clock', 's') + '</span>');
  }
  var rx = reactions(m);
  if (big) {
    b.appendChild(t);
    var foot = el('div', 'foot');
    if (rx) foot.appendChild(rx);
    foot.appendChild(meta);
    b.appendChild(foot);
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
  if (popEl && popEl._mid) {
    var n = q('.thread .msg[data-id="' + CSS.escape(popEl._mid) + '"]');
    if (n) popEl._anchor = popEl._chev ? q('.chev', n) : n; else closePop();
  }
  if (S.goto) { var g = S.goto; S.goto = null; S.jump = false; if (flash(g)) return; }
  if (atEnd || S.jump) { box.scrollTop = box.scrollHeight; S.jump = false; }
}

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
  if (!m) return;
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
  if (S.peer != id) { closeFind(); closeBar(); S.spoiled = {}; }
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
  if (!goto && window.matchMedia('(min-width: 641px)').matches) { input.focus(); savedRange = null; }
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

function emojiPicker(at, onPick, o){
  o = o || {};
  var p = openPop((o.title ? '<div class="ttl">' + esc(o.title) + '</div>' : '') + '<div class="sb"><div class="field">' + ico('search', 's') + '<input placeholder="Search emoji" aria-label="Search emoji"></div></div><div class="grid"><div class="emo-empty empty">Loading…</div></div><div class="catbar"></div>', at, 'emo', { alignRight: !o.title, above: !o.title, role: 'dialog', mid: o.mid });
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
  input.addEventListener('input', function(){ draw(input.value.trim()); grid.scrollTop = 0; });
  input.addEventListener('keydown', function(e){ if (e.key == 'Escape') { e.stopPropagation(); closePop(); if (!o.title) q('.cmp').focus(); } });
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
    + (c.v == 1 ? '<div class="sec"><div class="seclbl">Older Peerchat</div><div class="help" style="margin:0">' + esc(c.name) + ' has an older Peerchat. They see your messages as plain text, and get edits, deletions and reactions once they update.</div></div>' : '')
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
  else if (a == 'bar-close') closeBar();
});

// ---- composer: a small rich-text box ----
var input = q('.cmp');
try { document.execCommand('styleWithCSS', false, false); } catch (e) {}
function isEmpty(){ return !input.textContent.trim() && !q('.datechip', input); }
function fit(){
  if (!input.textContent && !input.querySelector('.datechip, br + *')) { if (input.innerHTML) input.innerHTML = ''; }
  q('.send').disabled = isEmpty();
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
    var inp = el('input');
    if (mode == 'link') { inp.placeholder = 'https://…'; inp.setAttribute('aria-label', 'Link address'); }
    else { inp.type = 'datetime-local'; inp.setAttribute('aria-label', 'Date and time'); var d = new Date(Date.now() + 864e5); d.setMinutes(0, 0, 0); inp.value = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); }
    var ok = el('button', 'btn main', mode == 'link' ? 'Add link' : 'Add date'); ok.type = 'button';
    box.appendChild(inp); box.appendChild(ok); fmtEl.appendChild(box);
    var go = function(){ mode == 'link' ? addLink(inp.value) : addDate(inp.value); };
    ok.addEventListener('mousedown', function(e){ e.preventDefault(); go(); });
    inp.addEventListener('keydown', function(e){ if (e.key == 'Enter') { e.preventDefault(); go(); } if (e.key == 'Escape') { e.preventDefault(); e.stopPropagation(); hideFmt(); restoreRange(); } });
    setTimeout(function(){ inp.focus(); }, 0);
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
document.addEventListener('selectionchange', function(){
  if (fmtEl && fmtEl.contains(document.activeElement)) return;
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
    var mine = S.msgs.filter(function(m){ return m.me; }).pop();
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
  rq.style.setProperty('--hue', kind == 'edit' || m.me ? 'var(--accent)' : hue(S.peer));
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
    + (m.me ? '<button class="mi" data-act-m="edit">' + ico('edit') + 'Edit</button>' : '')
    + '<button class="mi" data-act-m="copy">' + ico('copy') + 'Copy text</button>'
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
    + '<div class="note">' + esc(name) + '’s Peerchat honours the request, but it can’t undo a copy or screenshot they already made.</div>' + olderNote(), at, '', { mid: m.id });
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
document.addEventListener('keydown', function(e){
  var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) || document.activeElement.isContentEditable;
  if (e.key == '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); q('.q').focus(); return; }
  if (e.key == 'Escape') {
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
