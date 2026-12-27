/* Made-up files, for the example button and the tests. No real sample or person is in here. */
globalThis.Example = (() => {
  'use strict';
  const enc = (s) => new TextEncoder().encode(s);
  const p = (name, num, s) => ({ name, num, type: 18, esize: 1, n: enc(s).length + 1, data: Uint8Array.of(enc(s).length, ...enc(s)) });
  const c = (name, num, s) => ({ name, num, type: 19, esize: 1, n: enc(s).length + 1, data: Uint8Array.of(...enc(s), 0) });
  const chars = (name, num, s) => ({ name, num, type: 2, esize: 1, n: s.length, data: enc(s) });
  const raw = (name, num, type, ...data) => ({ name, num, type, esize: 4, n: 1, data: Uint8Array.from(data) });
  function signal(num, shift) {
    const dv = new DataView(new ArrayBuffer(4000));
    for (let i = 0; i < 2000; i++) dv.setInt16(2 * i, Math.round(20 + 900 * Math.exp(-0.5 * ((((i + shift) % 52) - 26) / 3.4) ** 2)));
    return { name: 'DATA', num, type: 4, esize: 2, n: 2000, data: new Uint8Array(dv.buffer) };
  }
  function tags({ sample, well, comment, fsa, protocol }) {
    return [
      ...(fsa ? [1, 2, 3, 4] : [9, 10, 11, 12]).map((n, i) => signal(n, i * 13)),
      ...(fsa ? [p('SpNm', 1, sample), p('StdF', 1, 'GS500LIZ'), c('PANL', 1, 'Identifiler_v2'), c('UDEF', 1, 'zaak 2026-014')]
        : [p('SMPL', 1, sample), chars('FWO_', 1, 'GATC'), chars('PBAS', 2, 'ACGTACGTAC')]),
      p('CMNT', 1, comment), p('CTTL', 1, 'Comment:'), p('LIMS', 1, 'a2de3f04ac0211dd9a0600065bddb0ed'),
      c('CTID', 1, 'Plaat_Voorbeeld_7'), c('CTNM', 1, 'Plaat_Voorbeeld_7'), c('CTOw', 1, 'F. Bakker'), p('User', 1, 'fbakker'),
      c('RunN', 1, 'Run_Lab2_2026-11-03_14-03_0512'), p('TUBE', 1, well), c('RPrN', 1, protocol),
      p('MCHN', 1, 'SeqStudio-0000-001'), c('HCFG', 4, 'UnitID=3;ArraySize=4;SerialNumber=0000-001;'),
      raw('RUND', 1, 10, 7, 234, 11, 3), raw('RUNT', 1, 11, 14, 3, 18, 0), p('SVER', 1, '3.0'),
    ];
  }
  function run() {
    const file = (name, o) => ({ name, bytes: Abif.write({ version: 101, tags: tags(o) }) });
    return [
      file('Jansen_E_HV1_F.ab1', { sample: 'Jansen_E_HV1_F', well: 'A1', comment: 'afname 3 november, E. Jansen', protocol: 'BDTv3_Run' }),
      file('Jansen_E_STR.fsa', { sample: 'Jansen_E_STR', well: 'B1', comment: 'afname 3 november, E. Jansen', fsa: true, protocol: 'STR_Jansen' }),
      file('Jansen_E_STR_herhaling.fsa', { sample: 'Jansen_E_STR', well: 'C1', comment: 'herhaling', fsa: true, protocol: 'STR_Run' }),
      file('Ladder.fsa', { sample: 'Ladder', well: 'D1', comment: '', fsa: true, protocol: 'STR_Run' }),
    ];
  }
  return { p, c, chars, raw, signal, tags, run };
})();
