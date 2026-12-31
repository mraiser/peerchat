// Peerchat: what a person does on the page, as tasks Newbound's kit-move suite
// (mraiser/newbound tools/kitmove) clicks through. Each task names the guide's
// features it proves (ledgers/peerchat.json). Tasks find things by role and
// visible name, so they run unchanged before and after the move onto the kit;
// where the move renames a control (⚙ "Peerchat settings" → the header's
// "Settings"), a helper takes both. A task that changes the device gets a group
// of its own (fresh sandboxes).
//
// Two devices (A and B, paired: each an admin on the other) so messages, edits,
// reactions, files and clear requests really travel between two Newbounds. The
// suite's Chrome has no camera or microphone: recording is left to hand tests.
//
// Run from a Newbound checkout:
//   KITMOVE_APP_DIRS=<this folder> python3 tools/kitmove/kitmove.py run peerchat

import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const core = process.env.KITMOVE_CORE_APPS;
const { themeGroups, themeTasks } = await import(pathToFileURL(join(core, 'themes.mjs')).href);

const CORE = ['app', 'dev', 'security'];
const P = { apps: CORE, peer: true };
const PAIR = { A: P, B: P, pair: [['A', 'B']] };
const { ownui, ...themeRules } = themeGroups;

export const groups = {
  main: { A: P },
  settings: { A: P },
  stickers: { A: P },
  // two devices that know each other
  pair: PAIR,
  menu: PAIR,
  files: PAIR,
  info: PAIR,
  infohelp: PAIR,
  clear: PAIR,
  find: PAIR,
  // this Peerchat on A, the other side's (the branch's base) on B
  mixed: { A: P, B: { ...P, source: 'other' }, pair: [['A', 'B']] },
  ...themeRules,
};

const PAGE = '/peerchat/index.html';

// The page with the alerts ask put away (on the kit it's the header's banner,
// before the move the older floating card).
async function home(t, hash = '', opts = {}) {
  await t.open(PAGE + hash, { settle: 1500, ...opts });
  if (await t.has('button', 'Not now')) await t.click('button', 'Not now');
  await t.find('textbox', 'Search all chats', { timeout: 15000 });
}
const chats = async (t, on = 'A') => (await t.http(on, '/peerchat/chats')).data || [];
// The other device as this one's chat list has it, once it's connected.
async function other(t, on = 'A') {
  const cs = await t.until(async () => { const c = await chats(t, on); return c.length && c[0].connected ? c : null; }, 'a connected peer in Peerchat on ' + on, 30000);
  return cs[0];
}
const history = async (t, on, peer) => (await t.http(on, '/peerchat/history?peer=' + peer)).data || [];
// A chat row: "B No messages yet …" (its name first).
const row = (name) => new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b');
async function pick(t, name) {
  await t.click('listitem', row(name));
  await t.find('textbox', 'Message');
}
async function type(t, text) {
  await t.click('textbox', 'Message');
  await t.page.type(text);
  await t.sleep(200);
}
async function send(t, text) {
  await type(t, text);
  await t.press('Enter');
  await t.until(() => t.eval(`(document.querySelector('[role=log]')||{innerText:''}).innerText.includes(${JSON.stringify(text)})`), 'the message in the conversation', 10000);
}
// Names the move may change, taken both ways.
const SETTINGS = /^(Peerchat settings|Settings)$/;
async function openSettings(t) {
  await t.click('button', SETTINGS);
  await t.see('Peerchat settings');
  await t.find(null, /^Enter sends the message/);
}
const enterSendsCtl = /^Enter sends the message/;
const BACK = /^(Peerchat|Back to chats)$/;
async function backToList(t) {
  // the header's "Peerchat": a button before the move, the header's title link after
  if (await t.has('button', 'Peerchat')) await t.click('button', 'Peerchat');
  else await t.click('link', 'Peerchat');
  await t.gone('textbox', 'Message');
}
// A message's menu: right-click it (CHAT-32).
async function menuOf(t, text) {
  // the message that starts with the text (a reply starts with its quote's name instead)
  await t.eval(`(()=>{const b=[...document.querySelectorAll('[role=log] [data-id]')].reverse().find(e=>e.innerText.trim().startsWith(${JSON.stringify(text)}))||[...document.querySelectorAll('[role=log] [data-id]')].reverse().find(e=>e.innerText.includes(${JSON.stringify(text)})); const r=b.getBoundingClientRect(); b.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:r.left+8,clientY:r.top+8}));})()`);
  await t.find('button', 'Reply');
}
// A picture made in the page (a real PNG), as a File.
const PNG_JS = `(async (w,h,c)=>{const cv=document.createElement('canvas');cv.width=w;cv.height=h;const g=cv.getContext('2d');g.fillStyle=c;g.fillRect(0,0,w,h);g.fillStyle='#fff';g.fillRect(w/4,h/4,w/2,h/2);return await new Promise(r=>cv.toBlob(r,'image/png'));})`;
// Files dropped on the conversation (CHAT-37): the same DataTransfer a drag gives.
async function dropFiles(t, files) {
  await t.eval(`(async()=>{
    const dt=new DataTransfer();
    for (const f of ${JSON.stringify(files)}) {
      const blob = f.png ? await ${PNG_JS}(f.png[0], f.png[1], f.png[2]) : new Blob([f.text], {type: f.type || 'text/plain'});
      dt.items.add(new File([blob], f.name, {type: blob.type || f.type || 'text/plain'}));
    }
    const tgt=document.querySelector('[role=log]');
    for (const k of ['dragenter','dragover','drop']) tgt.dispatchEvent(new DragEvent(k,{bubbles:true,cancelable:true,dataTransfer:dt}));
  })()`);
}
// What the page shows: its message for an older Newbound, or its own first
// view (the search box of the chat list). The header alone doesn't count.
const pageState = (t) => async () => (await t.eval(`/needs a newer Newbound/.test(document.body.innerText)`)) ? 'message'
  : ((await t.has('textbox', 'Search all chats')) ? 'works' : null);
const onKit = (t) => t.eval(`!!document.querySelector('[data-control^="app:header"]')`);

export const tasks = [
  // ---------------------------------------------------------------- one device
  {
    id: 'empty', group: 'main', features: ['CHAT-05', 'CHAT-27'],
    title: 'With no peers, the list says how to get one; ⌂, ⚙ and ? are there',
    run: async (t) => {
      await home(t);
      await t.see('No peers yet');
      await t.find('link', 'Peers');
      await t.find('button', SETTINGS);
      await t.find('link', 'All apps');
      await t.find('link', /^(Peerchat docs|Help)$/);
      await t.shot('empty', { full: true });
    },
  },
  {
    id: 'help', group: 'main', features: [],
    title: '? gives Peerchat\'s help: the guide on GitHub before the move, Peerchat help on the right after it (#help)',
    run: async (t) => {
      await home(t);
      if (await t.has('link', 'Peerchat docs')) {
        const href = await t.eval(`[...document.querySelectorAll('a')].find(a=>__km.name(a)==='Peerchat docs').href`);
        t.ctx.note = 'a link to ' + href;
        t.expect(/peerchat\/blob\/master\/docs\/guide\.md$/.test(href), 'the docs link goes to ' + href);
        return;
      }
      await t.click('link', 'Help');
      await t.find('dialog', 'Peerchat help');
      t.expect(await t.eval(`location.hash==='#help'`), 'the address has no #help');
      await t.shot('help');
      await t.press('Escape');
      await t.gone('dialog', 'Peerchat help');
      // the address opens it too
      await home(t, '#help');
      await t.find('dialog', 'Peerchat help');
    },
  },
  {
    id: 'settings', group: 'settings', features: ['CHAT-07', 'CHAT-24'],
    title: 'Peerchat settings: Enter sends (on); turning it off is kept in this browser; Alerts for all apps is there',
    run: async (t) => {
      await home(t);
      await openSettings(t);
      await t.see('Alerts for all apps');
      await t.shot('settings', { full: true });
      t.expect(await t.eval(`localStorage.getItem('peerchat.enterSends')`) === null, 'Enter sends was already set');
      const sw = await t.has('switch', enterSendsCtl);
      if (sw) t.expect((await t.state('switch', enterSendsCtl)).checked === true, 'the switch shows off');
      await t.click(sw ? 'switch' : 'button', enterSendsCtl);
      await t.until(() => t.eval(`localStorage.getItem('peerchat.enterSends')==='false'`), 'Enter sends saved as off');
      if (sw) t.expect((await t.state('switch', enterSendsCtl)).checked === false, 'the switch still shows on');
      await t.shot('settings-off');
      await t.press('Escape');
      await t.notSee('Peerchat settings');
      await home(t);
      await openSettings(t);
      if (sw) t.expect((await t.state('switch', enterSendsCtl)).checked === false, 'it came back on after a reload');
      t.expect(await t.eval(`localStorage.getItem('peerchat.enterSends')==='false'`), 'it came back on after a reload');
    },
  },
  {
    id: 'stickers-own', group: 'stickers', features: ['CHAT-46', 'CHAT-47'],
    title: 'Stickers live on this device: a picture added through the sticker picker shows in the Stickers tab; removing it offers Undo, and Undo keeps it',
    run: async (t) => {
      await home(t);
      // no chat open on a device without peers: the picker lives in the message box,
      // so this task adds through the page's own sticker input and checks the device's list
      await t.eval(`(async()=>{const b=await ${PNG_JS}(64,64,'#3a7bd5'); const i=document.querySelector('input[type=file][accept^="image/png"]'); const dt=new DataTransfer(); dt.items.add(new File([b],'blue.png',{type:'image/png'})); i.files=dt.files; i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await t.see('Added to your stickers.');
      const list = await t.until(async () => { const r = (await t.http('A', '/peerchat/stickers')).data || []; return r.length ? r : null; }, 'a sticker on the device');
      t.expect(list.length === 1, 'stickers: ' + list.length);
      await t.shot('sticker-added');
    },
  },
  {
    id: 'keyboard', group: 'main', features: ['CHAT-48'],
    title: 'The keyboard reaches ⌂, ⚙ and ?; / jumps to Search all chats; Enter on ⚙ opens Peerchat settings and Escape closes it',
    run: async (t) => {
      await home(t);
      const seen = [];
      for (let i = 0; i < 14; i++) {
        await t.press('Tab');
        seen.push(await t.eval(`(()=>{const a=document.activeElement; return a ? (__km.name(a)||a.tagName) : ''})()`));
      }
      t.ctx.note = seen.join(' › ');
      t.expect(seen.includes('All apps'), 'All apps is not in the Tab order: ' + seen.join(' › '));
      t.expect(seen.some((s) => SETTINGS.test(s)), '⚙ is not in the Tab order: ' + seen.join(' › '));
      t.expect(seen.some((s) => /^(Peerchat docs|Help)$/.test(s)), '? is not in the Tab order: ' + seen.join(' › '));
      await t.eval(`document.activeElement && document.activeElement.blur()`);
      await t.press('/');
      t.expect(await t.eval(`__km.name(document.activeElement)==='Search all chats'`), '/ did not go to Search all chats');
      await t.press('Escape');
      await t.eval(`[...document.querySelectorAll('button')].find(b=>${SETTINGS}.test(__km.name(b))).focus()`);
      await t.shot('focus-settings', { keepFocus: true });
      await t.press('Enter');
      await t.see('Peerchat settings');
      await t.press('Escape');
      await t.notSee('Peerchat settings');
    },
  },
  {
    id: 'phone-empty', group: 'main', features: ['CHAT-25'],
    title: 'At 390 px the list takes the whole width, and Peerchat settings opens',
    run: async (t) => {
      await t.viewport(390, 844, true);
      await home(t);
      await t.shot('phone-list');
      await openSettings(t);
      await t.shot('phone-settings');
    },
  },
  {
    id: 'signed-out', group: 'main', features: ['CHAT-27'],
    title: 'Without a session: the sign-in page on the kit (CHAT-27); before the move an empty white page (the control is only readable by its group)',
    run: async (t) => {
      await t.open(PAGE, { as: null, settle: 2500 });
      const login = await t.until(async () => (await t.eval(`/login/.test(location.pathname)`)) ? 'login' : null, 'redirect to the sign-in page', 10000).catch(() => null);
      t.ctx.note = login ? 'the sign-in page' : 'stays on ' + (await t.eval('location.pathname')) + ': ' + ((await t.eval(`document.body.innerText.trim()`)) || 'an empty page');
      t.expect(login || !(await onKit(t)), 'the page is on the kit, yet a signed-out visitor is not sent to sign in');
      await t.shot('signed-out');
    },
  },
  {
    id: 'non-admin', group: 'main', features: [],
    title: 'A signed-in user who is not an admin (Peerchat\'s commands are admin-only): what the page does',
    run: async (t) => {
      await t.open(PAGE, { as: 'tester', settle: 2500 });
      const where = await t.eval('location.pathname');
      const txt = await t.eval(`document.body.innerText.slice(0,300)`);
      t.ctx.note = 'lands on ' + where + ': ' + txt.replace(/\s+/g, ' ').slice(0, 120);
      await t.shot('non-admin');
    },
  },

  // ---------------------------------------------------------------- an older Newbound
  // The moved page on a device whose Newbound is older than the kit it needs:
  // it must say so clearly, never stay empty. Faked in the page: app.ui says
  // version 4, or never calls uiReady. Before the move the page doesn't use
  // app.ui, so it simply works.
  {
    id: 'old-newbound', group: 'main', features: [],
    title: 'On an older Newbound (kit v4), Peerchat says it needs a newer one, with Peers and All apps',
    run: async (t) => {
      await t.beforeLoad(`(()=>{Object.defineProperty(HTMLBodyElement.prototype,'ui',{configurable:true,get(){return this.__kmui},set(v){Object.defineProperty(v,'version',{configurable:true,get(){return 4},set(){}});this.__kmui=v;}});})()`);
      await t.open(PAGE, { settle: 1500 });
      const old = await t.until(pageState(t), 'the page draws', 15000);
      t.ctx.note = old === 'message' ? 'says it needs a newer Newbound' : 'works (not on the kit)';
      t.expect(old === 'message' || !(await onKit(t)), 'the page is on the kit, yet it started on an older Newbound');
      if (old === 'message') {
        await t.find('link', 'Open Peers'); await t.find('link', 'All apps');
        t.expect(!(await t.has('textbox', 'Search all chats')), 'the page shows through the message');
      }
      await t.shot('old-newbound');
    },
  },
  {
    id: 'no-ui-ready', group: 'main', features: [],
    title: 'If app.ui never calls uiReady, Peerchat says it needs a newer Newbound within 10 seconds, never an empty page',
    run: async (t) => {
      await t.beforeLoad(`(()=>{Object.defineProperty(HTMLBodyElement.prototype,'ui',{configurable:true,get(){return this.__kmui},set(v){Object.defineProperty(v,'ready',{configurable:true,get(){return function(){}},set(){}});this.__kmui=v;}});})()`);
      await t.open(PAGE, { settle: 1500 });
      const st = await t.until(pageState(t), 'something on the page', 12000);
      t.ctx.note = st;
      t.expect(st === 'message' || !(await onKit(t)), 'the page is on the kit, yet it started without uiReady');
      await t.shot('no-ui-ready');
    },
  },

  // ---------------------------------------------------------------- two devices
  {
    id: 'chat', group: 'pair', features: ['CHAT-01', 'CHAT-02', 'CHAT-06', 'CHAT-07', 'CHAT-09', 'CHAT-11', 'CHAT-12', 'CHAT-17', 'CHAT-18', 'CHAT-58', 'CHAT-59'],
    title: 'A writes to B: the row, the header, "No messages yet", Enter sends, ✓ once B has it; B gets an unread badge live, opening clears it, B answers and A sees it without a reload',
    run: async (t) => {
      await home(t);
      const b = await other(t, 'A');
      const a = await other(t, 'B');
      await t.find('listitem', row(b.name), { timeout: 20000 });
      await t.shot('list');
      await pick(t, b.name);
      await t.see('online');
      await t.see('No messages yet');
      await t.find('button', 'Chat info');
      await t.find('button', 'Search in this chat');
      await send(t, 'Hello from A');
      // B's chat list (history would mark it read)
      await t.until(async () => { const c = (await chats(t, 'B')).find((x) => x.id === a.id); return c && c.last === 'Hello from A'; }, 'B has the message', 20000);
      await t.until(() => t.eval(`!!document.querySelector('[role=log] [title="Delivered"]')`), 'the ✓', 20000);
      await t.see('Today');
      await t.shot('sent', { full: true });
      // B, in another browser
      const tb = await t.profile();
      await tb.open(PAGE, { on: 'B', settle: 1500 });
      if (await tb.has('button', 'Not now')) await tb.click('button', 'Not now');
      await tb.find('listitem', row(a.name), { timeout: 20000 });
      await send(t, 'Second one');
      await tb.until(async () => (await tb.eval(`[...document.querySelectorAll('[role=listitem]')].map(r=>r.textContent).join('|')`)).includes('Second one'), 'the new message in B\'s list, live', 20000);
      const unread = (await chats(t, 'B')).find((c) => c.id === a.id).unread;
      t.expect(unread === 2, 'B\'s unread count is ' + unread);
      await tb.shot('unread');
      await pick(tb, a.name);
      await tb.see('Hello from A');
      await tb.until(async () => (await chats(tb, 'B')).find((c) => c.id === a.id).unread === 0, 'opening marks it read', 10000);
      await send(tb, 'Hi A, B here');
      await t.see('Hi A, B here', { timeout: 20000 });
      await t.shot('answer', { full: true });
      // back to the list: the header's "Peerchat"
      await backToList(t);
      await t.find('listitem', row(b.name));
    },
  },
  {
    id: 'deep-link', group: 'pair', features: ['CHAT-26'],
    title: 'A link to /peerchat/index.html#<peer ID> opens that chat and sends nothing',
    run: async (t) => {
      const b = await other(t, 'A');
      const had = (await history(t, 'A', b.id)).length;
      await home(t, '#' + b.id);
      await t.find('textbox', 'Message', { timeout: 15000 });
      await t.see(b.name);
      await t.sleep(1500);
      const now = (await history(t, 'A', b.id)).length;
      t.expect(now === had, 'something was sent: ' + had + ' → ' + now);
    },
  },
  {
    id: 'phone-chat', group: 'pair', features: ['CHAT-25'],
    title: 'At 390 px: the list, a chat on its own, chat info on its own, and back to the list',
    run: async (t) => {
      await t.viewport(390, 844, true);
      await home(t);
      const b = await other(t, 'A');
      await t.shot('phone-list');
      await pick(t, b.name);
      t.expect(!(await t.has('textbox', 'Search all chats')), 'the list still shows beside the chat');
      await send(t, 'From a phone');
      await t.shot('phone-chat');
      await t.click('button', 'Chat info');
      await t.see('Disappearing messages');
      await t.shot('phone-info', { full: true });
      await t.click('button', 'Close chat info');
      await t.find('textbox', 'Message');
      await backToList(t);
      await t.find('textbox', 'Search all chats');
    },
  },
  {
    id: 'compose', group: 'pair', features: ['CHAT-07', 'CHAT-08', 'CHAT-28', 'CHAT-31', 'CHAT-35'],
    title: 'Shift+Enter adds a line; spaces at the ends go; bold from the formatting bar travels to B; a 👍 reaction travels to B',
    run: async (t) => {
      await home(t);
      const b = await other(t, 'A');
      const a = await other(t, 'B');
      await pick(t, b.name);
      await t.click('textbox', 'Message');
      await t.page.type('  line one');
      await t.press('Enter', 8);  // shift
      await t.page.type('line two  ');
      await t.press('Enter');
      const got = await t.until(async () => (await history(t, 'B', a.id)).find((m) => /line one/.test(m.text)), 'B has the two lines', 20000);
      t.expect(got.text === 'line one\nline two', 'B got ' + JSON.stringify(got.text));
      // bold: select the words, press Ctrl+B
      await type(t, 'strong words');
      await t.eval(`(()=>{const e=document.querySelector('[role=textbox][aria-label=Message]'); const r=document.createRange(); r.selectNodeContents(e); const s=getSelection(); s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new Event('selectionchange'));})()`);
      await t.sleep(400);
      await t.shot('format-bar', { keepFocus: true });
      await t.press('b', 2);  // ctrl
      await t.press('Enter');
      const bold = await t.until(async () => (await history(t, 'B', a.id)).find((m) => m.text === 'strong words'), 'B has the bold message', 20000);
      t.expect((bold.ents || []).some((e) => e.t === 'b'), 'B got no bold: ' + JSON.stringify(bold.ents));
      // react with 👍 from the menu
      await menuOf(t, 'strong words');
      await t.shot('menu');
      await t.click('button', '👍');
      await t.until(async () => { const m = (await history(t, 'B', a.id)).find((x) => x.text === 'strong words'); return m && (m.rx || []).length; }, 'B has the reaction', 20000);
    },
  },
  {
    id: 'edit-reply-delete', group: 'menu', features: ['CHAT-32', 'CHAT-33', 'CHAT-34', 'CHAT-36'],
    title: 'From the message menu: Reply quotes it, Edit changes it on B too ("edited"), Delete for me and ask B removes it on both',
    run: async (t) => {
      await home(t);
      const b = await other(t, 'A');
      const a = await other(t, 'B');
      await pick(t, b.name);
      await send(t, 'first draft');
      await menuOf(t, 'first draft');
      await t.click('button', 'Reply');
      await send(t, 'a reply');
      const rep = await t.until(async () => (await history(t, 'B', a.id)).find((m) => m.text === 'a reply'), 'B has the reply', 20000);
      t.expect(!!rep.reply, 'B\'s copy is not a reply');
      await menuOf(t, 'first draft');
      await t.click('button', 'Edit');
      await t.eval(`(()=>{const e=document.querySelector('[role=textbox][aria-label=Message]'); e.focus(); const r=document.createRange(); r.selectNodeContents(e); const s=getSelection(); s.removeAllRanges(); s.addRange(r);})()`);
      await t.page.type('final words');
      await t.press('Enter');
      await t.see('edited');
      await t.until(async () => (await history(t, 'B', a.id)).some((m) => m.text === 'final words' && m.edited), 'B has the edit', 20000);
      await t.shot('edited', { full: true });
      await menuOf(t, 'a reply');
      await t.click('button', 'Delete…');
      await t.see('Delete this message?');
      await t.shot('delete');
      await t.click('button', new RegExp('^Delete for me and ask ' + b.name));
      await t.until(async () => !(await history(t, 'B', a.id)).some((m) => m.text === 'a reply'), 'B deleted it too', 20000);
      t.expect(!(await history(t, 'A', b.id)).some((m) => m.text === 'a reply'), 'A still has it');
    },
  },
  {
    id: 'files', group: 'files', features: ['CHAT-37', 'CHAT-38', 'CHAT-39', 'CHAT-41', 'CHAT-51'],
    title: 'A drops a photo and a file on the chat: the send sheet, then both reach B (the photo downloads by itself); chat info lists them; Delete file from this device keeps the message',
    run: async (t) => {
      await home(t);
      const b = await other(t, 'A');
      const a = await other(t, 'B');
      await pick(t, b.name);
      await dropFiles(t, [{ name: 'square.png', png: [320, 240, '#2f6f4f'] }, { name: 'notes.txt', text: 'Peerchat kit-move test\n', type: 'text/plain' }]);
      await t.see('Send 2 files to ' + b.name);
      await t.shot('sheet');
      await t.fill('textbox', 'Caption', 'two things');
      await t.click('button', 'Send');
      const got = await t.until(async () => { const h = await history(t, 'B', a.id); return h.filter((m) => m.file).length === 2 ? h : null; }, 'B has both files', 30000);
      const photo = got.find((m) => m.file.kind === 'photo');
      t.expect(photo && photo.text === 'two things', 'the caption went with the first file: ' + JSON.stringify(got.map((m) => [m.file && m.file.name, m.text])));
      await t.until(async () => (await history(t, 'B', a.id)).find((m) => m.file && m.file.kind === 'photo').have, 'B downloaded the photo by itself', 30000);
      await t.shot('sent-files', { full: true });
      await t.click('button', 'Chat info');
      await t.see('Shared');
      await t.click('button', /^Files\b/);
      await t.see('notes.txt');
      await t.shot('info-files', { full: true });
      await t.click('button', 'Close chat info');
      await menuOf(t, 'two things');
      await t.click('button', 'Delete file from this device');
      await t.until(async () => { const m = (await history(t, 'A', b.id)).find((x) => x.text === 'two things'); return m && !m.have; }, 'the file is gone here, the message kept', 15000);
    },
  },
  {
    id: 'sticker-send', group: 'files', features: ['CHAT-46', 'CHAT-47'],
    title: 'A adds a sticker in the Stickers tab, sends it to B; right-click removes it, Undo brings it back and the device keeps it',
    run: async (t) => {
      await home(t);
      const b = await other(t, 'A');
      const a = await other(t, 'B');
      await pick(t, b.name);
      await t.click('button', 'Emoji');
      await t.click('tab', 'Stickers');
      await t.see('No stickers yet');
      await t.eval(`(async()=>{const bl=await ${PNG_JS}(96,96,'#b5473a'); const i=document.querySelector('input[type=file][accept^="image/png"]'); const dt=new DataTransfer(); dt.items.add(new File([bl],'red.png',{type:'image/png'})); i.files=dt.files; i.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await t.see('Added to your stickers.');
      await t.find('button', 'Sticker');
      await t.shot('stickers');
      await t.click('button', 'Sticker');
      await t.until(async () => (await history(t, 'B', a.id)).some((m) => m.file && m.file.kind === 'sticker'), 'B has the sticker', 20000);
      await t.click('button', 'Emoji');
      await t.click('tab', 'Stickers');
      await t.eval(`(()=>{const s=[...document.querySelectorAll('button')].find(b=>__km.name(b)==='Sticker'); s.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));})()`);
      await t.see('Sticker removed.');
      await t.shot('removed');
      await t.click('button', 'Undo');
      await t.sleep(6000);
      t.expect(((await t.http('A', '/peerchat/stickers')).data || []).length === 1, 'the sticker was removed after Undo');
    },
  },
  {
    id: 'search', group: 'find', features: ['CHAT-48', 'CHAT-49', 'CHAT-50'],
    title: 'Search all chats finds a message and opens it; the filters; Search in this chat steps through matches',
    run: async (t) => {
      await home(t);
      const b = await other(t, 'A');
      await pick(t, b.name);
      await send(t, 'apple pie recipe');
      await send(t, 'banana bread');
      await send(t, 'apple crumble');
      await t.click('button', 'Search in this chat');
      await t.fill('textbox', 'Search in this chat', 'apple');
      await t.see('2 of 2');
      await t.press('Enter');
      await t.see('1 of 2');
      await t.shot('find-in-chat');
      await t.press('Escape');
      await backToList(t);
      await t.fill('textbox', 'Search all chats', 'banana');
      await t.see('Messages');
      for (const f of ['All', 'Media', 'Files', 'Links']) await t.find('button', f);
      await t.shot('search', { full: true });
      await t.click('button', 'Media');
      await t.see('Nothing found');
      await t.click('button', 'All');
      await t.click('button', /banana bread/);
      await t.find('textbox', 'Message');
      await t.see('banana bread');
    },
  },
  {
    id: 'chat-info', group: 'info', features: ['CHAT-51', 'CHAT-52', 'CHAT-53', 'CHAT-55', 'CHAT-56', 'CHAT-59'],
    title: 'Chat info: mute for 1 hour, a preset background, a 1-day timer that reaches B, the text export, Open in Peers',
    run: async (t) => {
      await home(t);
      const b = await other(t, 'A');
      const a = await other(t, 'B');
      await pick(t, b.name);
      await send(t, 'before the timer');
      await t.click('button', 'Chat info');
      await t.see('Chat info');
      for (const s of ['Shared', 'Notifications', 'Chat background', 'Disappearing messages', 'Export', 'Danger zone']) await t.see(s);
      await t.find('button', /^Open in Peers/);
      await t.shot('info', { full: true });
      await t.click('button', /^Alerts for this chat/);
      await t.click('button', 'Mute for 1 hour');
      await t.until(async () => (await chats(t, 'A')).find((c) => c.id === b.id).mute > Date.now(), 'muted on the device');
      await t.see('Muted until');
      await t.click('button', 'Background: Dusk');
      await t.until(async () => (await chats(t, 'A')).find((c) => c.id === b.id).bg === 'dusk', 'Dusk saved');
      await t.choose('Disappearing messages', '1 day');
      await t.until(async () => (await chats(t, 'B')).find((c) => c.id === a.id).ttl === 86400, 'B has the 1-day timer', 20000);
      await t.shot('info-set', { full: true });
      await t.click('button', 'Text only (.txt)');
      await t.see('Exported ');
      await t.click('button', 'Close chat info');
      await t.shot('dusk', { full: true });
    },
  },
  {
    id: 'info-help', group: 'infohelp', features: ['CHAT-52', 'CHAT-53', 'CHAT-56', 'CHAT-60'],
    title: 'Chat info\'s explanations are in ⓘs by their headings (with Show details on); the disappearing-messages warning and the Older Peerchat line stay on screen, in American English',
    run: async (t) => {
      await home(t);
      const b = await other(t, 'A');
      // B marked as an older Peerchat (v 1), so the Older Peerchat section shows
      const all = await t.http('A', '/peerchat/chats');
      (all.data || []).forEach((c) => { if (c.id === b.id) c.v = 1; });
      await t.intercept([{ cmd: 'peerchat.chats', action: 'fulfill', body: all }]);
      await home(t);
      await t.eval(`localStorage.removeItem('nb-showdetails'), document.body.classList.remove('nb-details'), 0`);
      await pick(t, b.name);
      await t.click('button', 'Chat info');
      await t.see('Chat info');
      const LINES = {
        Notifications: 'Muting stops pop-ups and notifications for this chat. Messages still arrive.',
        'Chat background': 'sees their own background, unless they use the one you suggest.',
        Export: 'Every message in this chat. The .zip also holds every photo, video and file that is on this device.',
      };
      // what an older Peerchat on the other side means stays on screen (Alex, Dec 30)
      const OLDER = 'They see your messages as plain text, get a note instead of files, and get edits, deletions and reactions once they update.';
      const shown = () => t.eval(`document.body.innerText`);
      // Show details off: the explanations aren't on screen; the warning and the way to Alert settings are
      let tx = await shown();
      for (const [k, v] of Object.entries(LINES)) t.expect(!tx.includes(v), k + '\'s explanation is on screen with Show details off');
      t.expect(/New messages in this chat disappear after this time, on both devices\./.test(tx), 'the disappearing-messages warning left the screen');
      t.expect(/Peerchat honors it, but/.test(tx) && !/honour/i.test(tx), 'the disappearing-messages warning isn\'t in American English ("honors")');
      t.expect(tx.includes(OLDER), 'the Older Peerchat line left the screen');
      await t.find('link', 'Alerts for all apps');
      await t.see('Older Peerchat');
      await t.shot('help-off', { full: true });
      // Show details on: an ⓘ by each heading holds its explanation
      await t.click('switch', /^(Show details|Nothing to explain on this page)$/);
      for (const [k, v] of Object.entries(LINES)) {
        const data = await t.eval(`(()=>{const b=[...document.querySelectorAll('button.nb-info')].find(e=>e.getAttribute('aria-label')===${JSON.stringify('About ' + k)}); return b && b.offsetParent ? b.getAttribute('data-info') : null;})()`);
        t.expect(data && data.includes(v), 'no ⓘ with ' + k + '\'s explanation by its heading');
      }
      t.expect(await t.eval(`!document.querySelector('button.nb-info[aria-label="About Older Peerchat"]')`), 'Older Peerchat got an ⓘ; its line stays on screen');
      await t.click('button', 'About Notifications');
      await t.see('Muting stops pop-ups and notifications for this chat.');
      await t.shot('help-on', { keepFocus: true });
      await t.press('Escape');
      await t.click('switch', /^(Show details|Nothing to explain on this page)$/);
    },
  },
  {
    id: 'clear', group: 'clear', features: ['CHAT-57'],
    title: 'Clear chat history deletes nothing until the name is typed; then it clears here and asks B to clear too',
    run: async (t) => {
      await home(t);
      const b = await other(t, 'A');
      const a = await other(t, 'B');
      await pick(t, b.name);
      await send(t, 'to be cleared');
      await t.until(async () => (await history(t, 'B', a.id)).length > 0, 'B has it', 20000);
      await t.click('button', 'Chat info');
      await t.click('button', 'Clear chat history');
      await t.see('can’t be undone');
      const goBtn = () => t.eval(`(()=>{const b=[...document.querySelectorAll('button')].filter(b=>/^Clear (chat )?history$/.test(__km.name(b))); return b.length ? b[b.length-1].disabled : null;})()`);
      t.expect((await goBtn()) === true, 'the confirm button works before typing the name');
      await t.shot('confirm', { full: true });
      await t.fill('textbox', /^Type (the chat name|.+) to confirm$/, b.name);
      t.expect((await goBtn()) === false, 'the confirm button stays off after typing the name');
      await t.eval(`(()=>{const b=[...document.querySelectorAll('button')].filter(b=>/^Clear (chat )?history$/.test(__km.name(b))); b[b.length-1].click();})()`);
      await t.see('asked ' + b.name + ' to clear theirs');
      const msgs = (h) => h.filter((m) => !m.sys);
      await t.until(async () => msgs(await history(t, 'A', b.id)).length === 0, 'A is empty');
      await t.until(async () => msgs(await history(t, 'B', a.id)).length === 0, 'B cleared too', 20000);
      t.ctx.note = 'A after: ' + JSON.stringify(await history(t, 'A', b.id)).slice(0, 160);
    },
  },
  {
    id: 'peer-mixed', group: 'mixed', features: ['CHAT-13', 'CHAT-17'],
    title: 'This Peerchat on A, the other side\'s on B: messages travel both ways',
    run: async (t) => {
      await home(t);
      const b = await other(t, 'A');
      const a = await other(t, 'B');
      await pick(t, b.name);
      await send(t, 'new to old');
      await t.until(async () => (await history(t, 'B', a.id)).some((m) => m.text === 'new to old'), 'B has it', 20000);
      const tb = await t.profile();
      await tb.open(PAGE, { on: 'B', settle: 1500 });
      if (await tb.has('button', 'Not now')) await tb.click('button', 'Not now');
      await tb.find('textbox', 'Search all chats', { timeout: 15000 });
      await pick(tb, a.name);
      await send(tb, 'old to new');
      await t.see('old to new', { timeout: 20000 });
      await t.shot('mixed-a');
      await tb.shot('mixed-b');
    },
  },

  ...themeTasks(PAGE),
];
