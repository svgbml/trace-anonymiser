// node --test    (uses made-up files, so no patient or student data is needed)
const test = require('node:test');
const assert = require('node:assert');
const zlib = require('node:zlib');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const TOOL = require('./tool.js');
for (const f of ['kit-text', 'kit', 'abif', 'example', 'text']) require(`./${f}.js`);
const { read, write, show, clean, sampleName, codes, safe, fileNames, csv, zip } = globalThis.Abif;
const { p, c, chars, raw, signal, tags, run } = globalThis.Example;
const make = (list) => write({ version: 101, tags: list });
const value = (file, tag) => { const t = file.tags.find((x) => x.name + x.num === tag); return t && show(t); };
const has = (bytes, s) => Buffer.from(bytes).includes(s);
const person = { sample: 'Jansen_E_HV1_F', well: 'A1', comment: 'E. Jansen', protocol: 'BDTv3_Run' };

test('names, people, plate, dates and serial number leave the file', () => {
  const { bytes, left } = clean(read(make(tags(person))), 'S001'), out = read(bytes);
  for (const s of ['Jansen', 'akker', 'Plaat', 'Lab2', '0000-001', 'a2de3f04']) assert.ok(!has(bytes, s), s);
  assert.equal(value(out, 'SMPL1'), 'S001');
  assert.equal(value(out, 'RUND1'), '2000-01-01');
  assert.equal(value(out, 'RUNT1'), '00:00:00');
  assert.equal(value(out, 'HCFG4'), 'UnitID=3;ArraySize=4;SerialNumber=0;');
  assert.equal(value(out, 'TUBE1'), 'A1');
  assert.deepEqual(left, []);
});

test('measurements and base calls do not change', () => {
  for (const f of run()) {
    const before = read(f.bytes), after = read(clean(before, 'X').bytes);
    for (const t of before.tags.filter((x) => ['DATA', 'PBAS', 'FWO_', 'SVER', 'RPrN'].includes(x.name))) {
      assert.deepEqual(after.tags.find((x) => x.name === t.name && x.num === t.num), t);
    }
    assert.equal(after.tags.length, before.tags.length);
  }
});

test('loose bytes with an old name are left behind', () => {
  const src = make(tags(person)), bytes = new Uint8Array(src.length + 40);
  bytes.set(src); bytes.set(Buffer.from('oude naam: De Vries'), src.length + 5);
  const file = read(bytes);
  assert.ok(file.loose > 10);
  const out = clean(file, 'S001').bytes;
  assert.ok(!has(out, 'Vries'));
  assert.equal(read(out).loose, 0);
});

test('unknown text fields are removed, unknown numbers stay', () => {
  const num = { ...raw('Zz02', 1, 5, 0, 0, 1, 2) };
  const file = read(make([...tags(person), c('Zz01', 1, 'patient 12345'), { name: 'Zz03', num: 1, type: 1024, esize: 1, n: 12, data: Buffer.from('\x01\x02geheimpje\x00') }, num, raw('Zz04', 1, 10, 7, 234, 5, 5)]));
  const { bytes } = clean(file, 'S001'), out = read(bytes);
  assert.ok(!has(bytes, 'patient') && !has(bytes, 'geheim'));
  assert.deepEqual([...out.tags.find((t) => t.name === 'Zz02').data], [0, 0, 1, 2]);
  assert.equal(value(out, 'Zz041'), '2000-01-01');
});

test('a removed name that stays somewhere else is reported, and can be removed', () => {
  const file = read(make(tags({ ...person, protocol: 'Prot_jansen' })));
  const { left } = clean(file, 'S001');
  assert.deepEqual(left, [{ tag: 'RPrN1', key: 'RPrN', text: 'Jansen', fixable: true }]);
  assert.deepEqual(clean(file, 'S001', new Map([['RPrN', true]])).left, []);
});

test('the file name counts as a name too, and UTF-16 text is found', () => {
  const wide = { name: 'Rate', num: 1, type: 1024, esize: 1, n: 12, data: Buffer.from('Visser', 'utf16le') };
  assert.deepEqual(clean(read(make([signal(1, 0), wide])), 'S001', new Map(), 'visser.fsa').left.map((x) => [x.tag, x.fixable]), [['Rate1', false]]);
});

test('a field can be kept', () => {
  const { bytes, rows } = clean(read(make(tags(person))), 'S001', new Map([['RUND', false], ['TUBE', true]])), out = read(bytes);
  assert.equal(value(out, 'RUND1'), '2026-11-03');
  assert.equal(value(out, 'TUBE1'), '');
  assert.equal(rows.find((r) => r.tag === 'TUBE1').was, 'A1');
});

test('names outside ASCII are read and found', () => {
  const file = read(make([p('SMPL', 1, 'Müller'), c('RPrN', 1, 'x müller')]));
  assert.equal(sampleName(file), 'Müller');
  assert.equal(clean(file, 'S001').left[0].text, 'Müller');
});

test('replicates share a code and file names stay unique', () => {
  const list = codes(['A', 'B', 'A', '', ''], 'S');
  assert.deepEqual(list, ['S001', 'S002', 'S001', 'S003', 'S004']);
  assert.deepEqual(fileNames([{ code: 'S1', old: 'a.FSA' }, { code: 'S1', old: 'b.fsa' }, { code: 'S1', old: 'c.ab1' }]), ['S1.fsa', 'S1_2.fsa', 'S1.ab1']);
  assert.equal(safe('../é 1/2'), '_e_1_2');
});

test('broken files give a readable reason', () => {
  const bytes = make(tags(person));
  assert.throws(() => read(new Uint8Array(200)), { code: 'notabif' });
  assert.throws(() => read(bytes.subarray(0, bytes.length - 40)), { code: 'truncated' });
});

test('encrypted .hid content is refused, whatever the file is called', () => {
  const data = { ...signal(1, 0), type: 2, esize: 1, n: 4000 };
  assert.throws(() => read(make([p('SpNm', 1, 'x'), data])), { code: 'hid' });
});

test('old GeneScan results go, raw data stays', () => {
  const peaks = { name: 'PEAK', num: 1, type: 1024, esize: 96, n: 1, data: Buffer.alloc(96, 'rest Jansen ') };
  const { bytes, left } = clean(read(make([...tags({ ...person, fsa: true }), peaks])), 'S001');
  assert.ok(!has(bytes, 'Jansen') && read(bytes).tags.some((t) => t.name === 'DATA'));
  assert.deepEqual(left, []);
});

test('key list is safe to open in Excel', () => {
  assert.equal(csv([['=1+1', 'a"b']], ';'), '\ufeff"\'=1+1";"a""b"\r\n');
});

test('zip holds the files', () => {
  const data = Buffer.from('hello'), out = Buffer.concat(zip([{ name: 'a.ab1', data }]));
  assert.equal(out.readUInt32LE(14), zlib.crc32(data));
  assert.equal(out.subarray(35, 40).toString(), 'hello');
});

// ---------- the same in every tool from the starter kit ----------

const source = (f) => fs.readFileSync(`${__dirname}/${f}`, 'utf8');
test('tables: separators, quotes and numbers', () => {
  assert.deepEqual(Kit.parseCsv('\uFEFFa;b\r\n"x;1";"say ""hi"""\r\n\r\n'), [['a', 'b'], ['x;1', 'say "hi"']]);
  assert.deepEqual(Kit.parseCsv('a,b\n1,\n'), [['a', 'b'], ['1', '']]);
  assert.deepEqual(['12,4', '1.234,5', '1,234.5', '1.234.567', '-0.5', '1e-3', 'A1', '', '1,2,3'].map(Kit.number), [12.4, 1234.5, 1234.5, 1234567, -0.5, 0.001, null, null, null]);
  assert.equal(Kit.toCsv([['a;b', 1.5, '=1+1', '-3', null]], 'nl'), `\uFEFF"a;b";1,5;'=1+1;-3;\r\n`);
  assert.ok(Kit.isNewer('1.10.0', '1.9.3') && !Kit.isNewer('1.0.0', '1.0.0') && !Kit.isNewer('0.9.9', '1.0.0'));
});

test('Dutch and English have the same texts, and every text that is used exists', () => {
  const gaps = (s) => [...JSON.stringify(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const T of [TEXT, KIT_TEXT]) {
    assert.deepEqual(Object.keys(T.nl).sort(), Object.keys(T.en).sort());
    for (const k of Object.keys(T.nl)) {
      assert.deepEqual(gaps(T.nl[k]), gaps(T.en[k]), k);
      assert.equal(Array.isArray(T.nl[k]) && T.nl[k].length, Array.isArray(T.en[k]) && T.en[k].length, k);
    }
  }
  const code = source('index.html') + source('app.js') + source('kit.js');
  for (const [, k] of code.matchAll(/(?:data-t="|\bt\(')(\w+)["']/g)) if (!k.endsWith('_')) assert.ok(k in TEXT.nl || k in KIT_TEXT.nl, k);
});

test('every element that the code asks for is on the page', () => {
  const html = source('index.html');
  for (const [, id] of (source('app.js') + source('kit.js')).matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(html.includes(`id="${id}"`), id);
});

test('the build is one file that loads nothing from elsewhere', () => {
  execFileSync(process.execPath, [`${__dirname}/build.js`]);
  const html = source(`dist/${TOOL.file}`);
  assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
  assert.doesNotMatch(html, /<script[^>]+src=|<link[^>]+href="(?!data:)|@import/);
});
