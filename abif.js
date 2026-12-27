/* Finds and removes identifying fields in ABIF files (.ab1 and .fsa). No dependencies, no network.
   Loaded as a classic script so index.html also works when opened from disk (file://).

   Privacy by default: a text field that is not in the lists below counts as identifying.
   The file is written from scratch, so loose bytes that no field points to are left behind. */
globalThis.Abif = (() => {
  'use strict';
  const GROUPS = {
    sample: ['SMPL', 'SpNm', 'CMNT', 'CTTL', 'LIMS', 'SPEC', 'UDEF'],
    person: ['User', 'CTOw', 'CTow', 'RGOw', 'AUDT'],
    run: ['CTID', 'CTNM', 'RunN', 'RGNm', 'RGCm', 'PROJ', 'PRJT'],
    date: ['RUND', 'RUNT', 'BCTS'],
    machine: ['MCHN', 'HCFG4', 'SMLt', 'SMED'],
    analysis: ['PEAK', 'STAT', 'PRMS', 'SdCs', 'SdIC', 'LANS'], // GeneScan results; these hold stray pieces of computer memory
    unknown: [],
    well: ['TUBE', 'LANE'],
    protocol: ['RPrN', 'RMdN', 'RMdX', 'MODF', 'APrN', 'APrX', 'APFN', 'ANME', 'PANL', 'STYP', 'StdF', 'SnpS', 'MTXF', 'LAST'],
  };
  const ON = ['sample', 'person', 'run', 'date', 'machine', 'analysis', 'unknown']; // removed unless the user says otherwise
  const TECHNICAL = new Set(['APXV', 'APrV', 'CCDF', 'CpEP', 'DyeB', 'DyeN', 'DyeS', 'DySN', 'EVNT', 'FTab', 'FVoc', 'FWO_', 'Feat', 'GTyp', 'HCFG',
    'MODL', 'P2BA', 'PBAS', 'PCON', 'PDMF', 'PTYP', 'RMXV', 'RMdV', 'RPrV', 'Rate', 'SPAC', 'SVER', 'phCH', 'phDY']);
  const BASES = new Set(['PBAS', 'P2BA', 'PCON']); // sequence and quality, not words
  const NAME = new Set(['SMPL', 'SpNm']);
  const GROUP = new Map(Object.entries(GROUPS).flatMap(([g, list]) => list.map((k) => [k, g])));
  const CHAR = 2, DATE = 10, TIME = 11, PSTRING = 18, CSTRING = 19, USER = 1024;
  const NUMBERS = new Set([3, 4, 5, 7, 8, 12, 13]);

  const latin1 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return s; };
  const ascii = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
  const fail = (code, message) => Object.assign(new Error(message), { code });
  const view = (u8) => new DataView(u8.buffer, u8.byteOffset, u8.byteLength);

  // ---------- file format (big-endian, 28-byte directory entries) ----------

  function read(u8) {
    if (u8.length < 128 || latin1(u8.subarray(0, 4)) !== 'ABIF') throw fail('notabif', 'not an ABIF file');
    const dv = view(u8), count = dv.getInt32(18), dir = dv.getInt32(26);
    if (count < 1 || dir < 0 || dir + 28 * count > u8.length) throw fail('truncated', 'file is truncated');
    const used = [[0, 34], [dir, dir + 28 * count]];
    const tags = Array.from({ length: count }, (_, i) => {
      const at = dir + 28 * i, size = dv.getInt32(at + 16), where = size <= 4 ? at + 20 : dv.getInt32(at + 20);
      if (size < 0 || where < 0 || where + size > u8.length) throw fail('truncated', 'file is truncated');
      used.push([where, where + size]);
      return { name: latin1(u8.subarray(at, at + 4)), num: dv.getInt32(at + 4), type: dv.getInt16(at + 8), esize: dv.getInt16(at + 10),
        n: dv.getInt32(at + 12), data: u8.subarray(where, where + size) };
    });
    if (tags.some((t) => t.name === 'DATA' && !NUMBERS.has(t.type))) throw fail('hid', 'encrypted measurements, as in .hid files');
    return { version: dv.getInt16(4), tags, loose: looseBytes(u8, used) };
  }

  /** Number of bytes other than zero that no field points to, such as the previous version of an edited field. */
  function looseBytes(u8, used) {
    let end = 0, n = 0;
    for (const [a, b] of [...used.sort((x, y) => x[0] - y[0]), [u8.length, u8.length]]) {
      for (let i = end; i < a; i++) if (u8[i]) n++;
      end = Math.max(end, b);
    }
    return n;
  }

  function write({ version, tags }) {
    const body = tags.reduce((s, t) => s + (t.data.length > 4 ? t.data.length : 0), 128);
    const out = new Uint8Array(body + 28 * tags.length), dv = view(out);
    out.set(ascii('ABIF')); dv.setInt16(4, version);
    out.set(ascii('tdir'), 6); dv.setInt32(10, 1); dv.setInt16(14, 1023); dv.setInt16(16, 28);
    dv.setInt32(18, tags.length); dv.setInt32(22, 28 * tags.length); dv.setInt32(26, body);
    let end = 128;
    tags.forEach((t, i) => {
      const at = body + 28 * i;
      out.set(ascii(t.name), at);
      dv.setInt32(at + 4, t.num); dv.setInt16(at + 8, t.type); dv.setInt16(at + 10, t.esize); dv.setInt32(at + 12, t.n); dv.setInt32(at + 16, t.data.length);
      if (t.data.length <= 4) out.set(t.data, at + 20);
      else { dv.setInt32(at + 20, end); out.set(t.data, end); end += t.data.length; }
    });
    return out;
  }

  // ---------- fields ----------

  function decode(u8) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); } catch { return latin1(u8); }
  }
  /** What a field says, as text. Scrambled and binary fields give their readable parts. */
  function show(t) {
    const d = t.data, dv = view(d), pad = (n, w = 2) => String(n).padStart(w, '0');
    if (t.type === PSTRING) return decode(d.subarray(1, 1 + (d[0] || 0)));
    if (t.type === CSTRING || t.type === CHAR) return decode(d).replace(/\0+$/, '');
    if (t.type === DATE && d.length >= 4) return `${pad(dv.getInt16(0), 4)}-${pad(d[2])}-${pad(d[3])}`;
    if (t.type === TIME && d.length >= 4) return `${pad(d[0])}:${pad(d[1])}:${pad(d[2])}`;
    if (t.name === 'LANE' && d.length === 2) return String(dv.getInt16(0));
    return (latin1(d).match(/[ -~]{4,}/g) || []).join(' ');
  }

  const isText = (t) => [CHAR, PSTRING, CSTRING].includes(t.type);
  const key = (t) => (GROUP.has(t.name + t.num) ? t.name + t.num : t.name);
  /** Group of a field, or null for measurements and technical settings that always stay. */
  function group(t) {
    const g = GROUP.get(key(t));
    if (g) return g;
    if (t.type === DATE || t.type === TIME) return 'date';
    if (TECHNICAL.has(t.name) || NUMBERS.has(t.type)) return null;
    return /[^\s\0]/.test(show(t)) ? 'unknown' : null;
  }
  const isOn = (t, choice) => { const g = group(t), k = key(t); return g !== null && (choice.has(k) ? choice.get(k) : ON.includes(g)); };

  const pstring = (s) => Uint8Array.of(s.length, ...ascii(s));
  /** The cleaned field, or null if the field goes completely. Empty text is normal in ABIF files. */
  function blank(t, code) {
    const put = (data, n = data.length) => ({ ...t, data, n });
    const text = (s) => put(t.type === PSTRING ? pstring(s) : t.type === CSTRING ? ascii(s + '\0') : ascii(s));
    if (NAME.has(t.name) && isText(t)) return text(code);
    if (t.type === DATE) return put(Uint8Array.of(7, 208, 1, 1), t.n); // 1 January 2000: software may refuse a date of zero
    if (t.type === TIME) return put(new Uint8Array(4), t.n);
    if (t.name === 'BCTS' && t.type === PSTRING) return text('2000-01-01 00:00:00 +00:00');
    if (t.name + t.num === 'HCFG4') { const s = show(t), z = s.replace(/(SerialNumber=)[^;]*/i, '$10'); return text(z !== s ? z : ''); }
    if (t.type === PSTRING || t.type === CSTRING) return text('');
    return null;
  }

  const sampleName = (file) => { const t = file.tags.find((x) => NAME.has(x.name) && show(x).trim()); return t ? show(t).trim() : ''; };

  // ---------- cleaning ----------

  // Words that say nothing about a sample; without this list they would set off the check below.
  const COMMON = new Set(['sample', 'samples', 'plate', 'comment', 'user', 'currentuser', 'base', 'sequencing', 'analysis', 'default', 'control', 'test', 'data', 'none', 'name', 'forward', 'reverse', 'primer', 'date', 'time']);

  /** Returns the new file, a list of all changes, and removed text that is still somewhere else in the file. */
  function clean(file, code, choice = new Map(), fileName = '') {
    const rows = [], tags = [], needles = new Set();
    const whole = (s) => { if (s.trim().length >= 4) needles.add(s.trim()); };
    whole(fileName.replace(/\.[^.]*$/, ''));
    for (const t of file.tags) {
      const g = group(t), on = isOn(t, choice), now = on ? blank(t, code) : t;
      if (now) tags.push(now);
      if (g) rows.push({ tag: t.name + t.num, key: key(t), group: g, on, was: show(t), now: now ? show(now) : null, binary: t.type === 1 || t.type >= USER });
      if (on && ['sample', 'person', 'run', 'machine', 'unknown'].includes(g) && isText(t) && !['SMLt', 'SMED'].includes(t.name)) { // a polymer lot is often just 'POP6'
        whole(show(t));
        if (g === 'sample' || g === 'person') show(t).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4 && !COMMON.has(w.toLowerCase())).forEach((w) => needles.add(w));
      }
    }
    const bytes = write({ version: file.version, tags });
    return { bytes, rows, left: leftovers(read(bytes), needles, choice) };
  }

  /** Looks for removed text in every field that stayed, read back from the file that will be saved. */
  function leftovers(file, needles, choice) {
    const found = [];
    for (const t of file.tags) {
      if (BASES.has(t.name) || isOn(t, choice)) continue;
      const forms = NUMBERS.has(t.type) ? [latin1(t.data)] : [latin1(t.data), show(t), latin1(t.data).replace(/\0/g, '')]; // the last one finds UTF-16
      const hay = forms.join('\n').toLowerCase();
      for (const s of needles) {
        if (NUMBERS.has(t.type) && s.length < 6) continue; // in thousands of measurements a short text turns up by chance
        if (hay.includes(s.toLowerCase())) found.push({ tag: t.name + t.num, key: key(t), text: s, fixable: group(t) !== null });
      }
    }
    return found;
  }

  // ---------- batch ----------

  /** Files of the same sample get the same code, so that replicates stay recognisable. */
  function codes(names, prefix) {
    const seen = new Map(), width = Math.max(3, String(names.length).length);
    return names.map((name, i) => {
      const id = name || `\0${i}`;
      if (!seen.has(id)) seen.set(id, prefix + String(seen.size + 1).padStart(width, '0'));
      return seen.get(id);
    });
  }
  const safe = (s) => s.normalize('NFKD').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^\.+/, '').slice(0, 60);
  /** New file names; a second file with the same code gets _2. */
  function fileNames(list) { // list of { code, old }
    const used = new Set();
    return list.map(({ code, old }) => {
      const ext = (old.match(/\.(ab1|abi|fsa)$/i) || ['.ab1'])[0].toLowerCase();
      let name = code + ext;
      for (let k = 2; used.has(name.toLowerCase()); k++) name = `${code}_${k}${ext}`;
      used.add(name.toLowerCase());
      return name;
    });
  }
  /** CSV for Excel. A text that Excel would run as a formula gets an apostrophe. */
  const csv = (rows, sep) => '\ufeff' + rows.map((r) => r.map((v) => `"${String(v).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`).join(sep)).join('\r\n') + '\r\n';

  // ---------- zip (stored, no compression, no real dates) ----------

  const CRC = Uint32Array.from({ length: 256 }, (_, c) => { for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); return c; });
  const crc32 = (u8) => { let c = ~0; for (const v of u8) c = CRC[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0; };
  function zip(files) {
    const parts = [], dir = [];
    let at = 0, dirSize = 0;
    for (const { name, data } of files) {
      const nm = new TextEncoder().encode(name), local = new DataView(new ArrayBuffer(30)), central = new DataView(new ArrayBuffer(46));
      const common = [[20, 2], [0x800, 2], [0, 2], [0, 2], [33, 2], [crc32(data), 4], [data.length, 4], [data.length, 4], [nm.length, 2]];
      const put = (dv, o) => common.forEach(([v, s]) => { s === 2 ? dv.setUint16(o, v, true) : dv.setUint32(o, v, true); o += s; });
      local.setUint32(0, 0x04034b50, true); put(local, 4);
      central.setUint32(0, 0x02014b50, true); central.setUint16(4, 20, true); put(central, 6); central.setUint32(42, at, true);
      parts.push(new Uint8Array(local.buffer), nm, data);
      dir.push(new Uint8Array(central.buffer), nm);
      at += 30 + nm.length + data.length; dirSize += 46 + nm.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, dirSize, true); end.setUint32(16, at, true);
    return [...parts, ...dir, new Uint8Array(end.buffer)];
  }

  return { read, write, show, group, key, clean, sampleName, codes, safe, fileNames, csv, zip, groups: Object.keys(GROUPS), isOnByDefault: (g) => ON.includes(g) };
})();
