'use strict';
const VERSION = '1.0.0'; // same as the release tag, without the v
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const recall = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const remember = (k, v) => { try { localStorage.setItem(k, v); } catch { /* not remembered */ } };
let lang = recall('lang') || (navigator.language.startsWith('nl') ? 'nl' : 'en');
const t = (key, vars = {}) => TEXT[lang][key].replace(/\{(\w+)\}/g, (_, k) => vars[k]);
const fieldName = (key) => TEXT[lang].tags[key];

let files = []; // { old, size, file, name, id, code, result }
let bad = [], current = null, message = null, nextId = 0;
const typed = new Map(); // sample id -> name typed by the user
const choice = new Map(); // field -> remove or keep, where the user changed it

// ---------- state ----------

function recompute() {
  const prefix = Abif.safe($('prefix').value);
  const auto = Abif.codes(files.map((f) => f.id), prefix);
  files.forEach((f, i) => { f.code = typed.get(f.id) || auto[i]; f.result = Abif.clean(f.file, f.code, choice, f.old); });
  render();
}
const groupOf = (row) => TEXT[lang].groups[row.group];

async function add(list) {
  message = ['busy']; render();
  await new Promise((r) => setTimeout(r)); // lets the message appear
  let n = 0, dup = 0;
  bad = [];
  for (const { name, bytes } of list) {
    if (files.some((f) => f.old === name && same(f.bytes, bytes))) { dup++; continue; }
    if (/\.hid$/i.test(name)) { bad.push([name, 'hid']); continue; }
    try {
      const file = Abif.read(bytes), sample = Abif.sampleName(file);
      files.push({ old: name, bytes, file, name: sample, id: sample || `\0${nextId++}` });
      n++;
    } catch (e) { bad.push([name, TEXT[lang][e.code] ? e.code : 'unknownError']); }
  }
  files.sort((a, b) => a.old.localeCompare(b.old, undefined, { numeric: true }));
  current = files.includes(current) ? current : files[0] || null;
  message = !list.length ? ['none'] : ['done', { n }, dup];
  recompute();
}
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const wanted = (name) => /\.(ab1|abi|fsa|hid)$/i.test(name); // .hid only to say why it is refused
const load = async (list) => add(await Promise.all([...list].filter((f) => wanted(f.name)).map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }))));

// ---------- save ----------

function download(name, parts, type = 'application/octet-stream') {
  const a = el('a', { href: URL.createObjectURL(new Blob(parts, { type })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const newNames = () => Abif.fileNames(files);
function save() {
  const names = newNames();
  if (files.length === 1) download(names[0], [files[0].result.bytes]);
  else download(lang === 'nl' ? 'geanonimiseerd.zip' : 'anonymised.zip', Abif.zip(files.map((f, i) => ({ name: names[i], data: f.result.bytes }))));
  message = ['saved', { n: files.length === 1 ? t('count1') : t('count', { n: files.length }) }];
  renderStatus();
}
function saveKey() {
  const names = newNames();
  download(lang === 'nl' ? 'sleutellijst_NIET_DELEN.csv' : 'key_list_DO_NOT_SHARE.csv',
    [Abif.csv([TEXT[lang].keyHead, ...files.map((f, i) => [f.old, f.name, names[i], f.code])], lang === 'nl' ? ';' : ',')], 'text/csv');
  message = ['savedKey'];
  renderStatus();
}

// ---------- screen ----------

function render() {
  $('start').hidden = files.length > 0;
  $('work').hidden = !files.length;
  $('clear').disabled = !files.length && !bad.length;
  renderStatus();
  if (!files.length) return;
  const flagged = files.filter((f) => f.result.left.length).length;
  $('verdict').textContent = flagged ? t('leftAll', { n: flagged, m: files.length }) : t('leftNone');
  $('verdict').className = flagged ? 'warn' : 'good';
  renderNames();
  renderFields();
}
function renderStatus() {
  $('status').textContent = message ? [t(message[0], message[1]), message[2] ? t('dup', { n: message[2] }) : '', bad.length ? t('bad', { n: bad.length }) + ':' : ''].filter(Boolean).join(' ') : '';
  $('bad').replaceChildren(...bad.map(([name, code]) => el('li', {}, `${name}: ${t(code)}`)));
}
function renderNames() {
  const owner = new Map(), twice = new Set();
  for (const f of files) { const c = f.code.toLowerCase(); if (owner.has(c) && owner.get(c) !== f.id) twice.add(c); owner.set(c, f.id); }
  $('nameRows').replaceChildren(...files.map((f, i) => {
    const input = el('input', { type: 'text', value: f.code, maxLength: 60, spellcheck: false, autocomplete: 'off', id: 'code' + i });
    input.setAttribute('aria-label', t('codeFor', { s: f.old }));
    input.onchange = () => { const c = Abif.safe(input.value); if (c) typed.set(f.id, c); else typed.delete(f.id); recompute(); };
    const pick = el('button', { type: 'button', className: 'link', onclick: () => { current = f; $('fieldPane').scrollTop = 0; renderNames(); renderFields(); $('nameRows').querySelector('[aria-current=true] button').focus(); } }, f.old);
    const row = el('tr', {}, el('td', {}, pick), el('td', { className: f.name ? '' : 'dim' }, f.name || t('noName')),
      el('td', {}, input, ...(twice.has(f.code.toLowerCase()) ? [el('small', { className: 'warn' }, t('twice'))] : [])),
      el('td', {}, el('span', { className: f.result.left.length ? 'warn' : 'good' }, t(f.result.left.length ? 'check' : 'fine'))));
    row.setAttribute('aria-current', f === current);
    return row;
  }));
}
const short = (s) => (s.length > 160 ? s.slice(0, 160) + '…' : s);
function renderFields() {
  const { rows, left } = current.result;
  $('fileName').textContent = current.old;
  $('loose').hidden = !current.file.loose;
  $('loose').textContent = t('loose', { n: current.file.loose.toLocaleString(lang) });
  // One line per field and value: the four run dates are one field.
  const byKey = new Map();
  for (const r of rows) byKey.set(r.key, [...(byKey.get(r.key) || []), r]);
  const once = (list) => [...new Set(list)].map(short).join(', ');
  const body = [];
  for (const g of Abif.groups) {
    const keys = [...byKey].filter(([, r]) => r[0].group === g && r.some((x) => x.was || x.binary));
    if (keys.length) body.push(el('tr', { className: 'group' }, el('th', { colSpan: 4, scope: 'colgroup' }, groupOf({ group: g }))));
    for (const [key, list] of keys) {
      const id = 'f_' + key, on = list[0].on;
      const box = el('input', { type: 'checkbox', checked: on, id });
      box.onchange = () => { choice.set(key, box.checked); recompute(); $(id).focus(); };
      const was = list[0].binary ? el('i', {}, t('binary')) : once(list.map((r) => r.was));
      const now = !on ? el('span', { className: 'dim' }, t('same')) : list[0].now === null ? el('i', {}, t('gone')) : once(list.map((r) => r.now)) || el('i', {}, t('empty'));
      const flag = left.some((x) => x.key === key);
      body.push(el('tr', { className: flag ? 'flag' : '' }, el('td', {}, box), el('td', {}, el('label', { htmlFor: id }, fieldName(key) || key, ' ', el('code', {}, key))),
        el('td', { className: on ? 'was' : '' }, was), el('td', {}, now)));
    }
  }
  $('fieldRows').replaceChildren(...body);
  $('left').hidden = !left.length;
  $('leftList').replaceChildren(...left.map((x) => {
    const li = el('li', {}, t('leftItem', { s: x.text, f: `${fieldName(x.key) || x.key} (${x.tag})` }) + ' ');
    if (x.fixable) li.append(el('button', { type: 'button', onclick: () => { choice.set(x.key, true); recompute(); $('f_' + x.key)?.focus(); } }, t('leftFix')));
    else li.append(el('span', { className: 'dim' }, t('leftNo')));
    return li;
  }));
}
function renderText() {
  document.documentElement.lang = lang;
  document.title = t('app');
  document.querySelectorAll('[data-t]').forEach((e) => { e.textContent = t(e.dataset.t); });
  $('lang').textContent = t('other');
  $('lang').lang = lang === 'nl' ? 'en' : 'nl';
  $('limits').replaceChildren(...TEXT[lang].limits.map((x) => el('li', {}, x)));
  $('network').textContent = t('network', { v: VERSION });
  render();
}

// ---------- controls ----------

for (const id of ['files', 'folder']) $(id).onchange = async (e) => { const list = [...e.target.files]; e.target.value = ''; await load(list); };
$('example').onclick = () => add(Example.run());
$('prefix').value = 'sample_';
$('prefix').onchange = () => { $('prefix').value = Abif.safe($('prefix').value); if (files.length) recompute(); };
$('save').onclick = save;
$('saveKey').onclick = saveKey;
$('clear').onclick = () => {
  if (typed.size && !confirm(t('sureClear'))) return;
  files = []; bad = []; current = null; message = null; typed.clear(); choice.clear(); render();
};
$('help').onclick = () => $('about').showModal();
$('lang').onclick = () => { lang = lang === 'nl' ? 'en' : 'nl'; remember('lang', lang); renderText(); };

async function walk(entry) {
  if (entry.isFile) return [await new Promise((ok, no) => entry.file(ok, no))];
  const reader = entry.createReader(), out = [];
  for (;;) { // readEntries gives at most 100 at a time
    const part = await new Promise((ok, no) => reader.readEntries(ok, no));
    if (!part.length) return out;
    for (const e of part) out.push(...await walk(e));
  }
}
let depth = 0;
const hint = (on) => { $('hint').hidden = !on; };
addEventListener('dragenter', (e) => { e.preventDefault(); depth++; hint(true); });
addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; hint(false); } });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', async (e) => {
  e.preventDefault(); depth = 0; hint(false);
  const plain = [...e.dataTransfer.files], entries = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  try { await load((await Promise.all(entries.map(walk))).flat()); } catch { await load(plain); }
});
renderText();
