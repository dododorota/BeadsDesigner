import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STITCHES, fixStitch, stitchCount, stitchLayout, stitchNeighbors, stitchMirror, remapBeads, repeatStitchRows,
  stitchInstructions, plural, visibleRows, rowsFromVisible,
} from '../js/stitches.js';
import { createProject, createBlankProject, normalizeProject, setStitch, modeApi, floodFill, dimensions, instructionsText, removePaletteColor } from '../js/model.js';

const BEAD = { d: 2, h: 1.4 };
const lay = (o) => stitchLayout(fixStitch(o), BEAD);

test('każdy ścieg ma tyle komórek, ile koralików, z unikalnymi numerami w kolejności', () => {
  for (const kind of Object.keys(STITCHES)) for (const form of ['flat', 'tube']) {
    const st = fixStitch({ kind, form, width: 8, rows: 5 });
    const l = stitchLayout(st, BEAD);
    assert.equal(l.cells.length, stitchCount(st), `${kind} ${form}`);
    l.cells.forEach((c, i) => assert.equal(c.id, i, `${kind}: id = indeks`));
    for (const c of l.cells) {
      assert.ok(c.x >= 0 && c.x < l.width && c.y >= 0 && c.y < l.height, `${kind}: komórka w granicach schematu`);
    }
  }
});

test('reguły ściegów: herringbone parzysty, PRAW zawsze rurką, skręt tylko w rurce herringbone', () => {
  assert.equal(fixStitch({ kind: 'herringbone', width: 7 }).width, 8);
  assert.equal(fixStitch({ kind: 'praw', form: 'flat' }).form, 'tube');
  assert.equal(fixStitch({ kind: 'peyote', form: 'tube', twist: true }).twist, false);
  assert.equal(fixStitch({ kind: 'herringbone', form: 'tube', twist: true }).twist, true);
  assert.equal(fixStitch({ kind: 'nieznany' }).kind, 'peyote');
});

test('peyote: sąsiednie kolumny przesunięte o pół koralika', () => {
  const l = lay({ kind: 'peyote', width: 4, rows: 3 });
  assert.equal(l.cells[1].y - l.cells[0].y, -0.5);
  assert.equal(l.cells[1].a, 0, 'otwór poziomo');
});

test('brick: co drugi rząd przesunięty, koraliki stoją pionowo', () => {
  const l = lay({ kind: 'brick', width: 4, rows: 2 });
  assert.equal(l.cells[4].x - l.cells[0].x, 0.5);
  assert.equal(l.cells[0].a, Math.PI / 2);
});

test('herringbone: pary pochylone w przeciwne strony (V)', () => {
  const l = lay({ kind: 'herringbone', width: 4, rows: 1 });
  assert.ok(l.cells[0].a > Math.PI / 2 && l.cells[1].a < Math.PI / 2);
});

test('PRAW: podłogi leżą, ściany stoją, liczba koralików n·(2·klatki+1)', () => {
  const st = fixStitch({ kind: 'praw', sides: 4, rows: 3 });
  const l = stitchLayout(st, BEAD);
  assert.equal(l.cells.length, 4 * 7);
  assert.equal(l.cells.filter((c) => c.part === 'wall').every((c) => c.a === Math.PI / 2), true);
  assert.equal(l.cells.filter((c) => c.part === 'floor').length, 16);
});

test('sąsiedzi: w rurce schemat zawija się z prawej na lewą', () => {
  const flat = lay({ kind: 'square', width: 6, rows: 2 });
  const tube = lay({ kind: 'square', form: 'tube', width: 6, rows: 2 });
  assert.ok(!stitchNeighbors(flat, 0).includes(5));
  assert.ok(stitchNeighbors(tube, 0).includes(5));
});

test('odbicie lewo–prawo w tym samym rzędzie, tylko płasko', () => {
  const st = fixStitch({ kind: 'brick', width: 5, rows: 2, mirror: true });
  assert.equal(stitchMirror(st, 0), 4);
  assert.equal(stitchMirror(st, 6), 8);
  assert.equal(stitchMirror({ ...st, form: 'tube' }, 0), null);
});

test('zmiana rozmiaru i ściegu zachowuje wzór w rzędach i kolumnach', () => {
  const p = createBlankProject('stitch');
  setStitch(p, { kind: 'square', width: 4, rows: 3 });
  p.stitch.beads[5] = 3; // rząd 2, kolumna 2
  setStitch(p, { kind: 'brick', width: 6, rows: 5 });
  assert.equal(p.stitch.beads.length, 30);
  assert.equal(p.stitch.beads[1 * 6 + 1], 3);
  setStitch(p, { kind: 'praw', rows: 2 });
  assert.equal(p.stitch.beads.length, 4 * 5);
});

test('powielanie rzędów', () => {
  const st = fixStitch({ kind: 'square', width: 2, rows: 4 });
  const beads = [1, 2, 3, 4, 0, 0, 0, 0];
  repeatStitchRows(st, beads, 1);
  assert.deepEqual(beads, [1, 2, 1, 2, 1, 2, 1, 2]);
});

test('peyote: rzędy w instrukcji to przejścia igłą (dwa razy więcej niż koralików w kolumnie)', () => {
  const st = fixStitch({ kind: 'peyote', width: 6, rows: 3 });
  assert.equal(visibleRows(st), 6);
  assert.equal(rowsFromVisible('peyote', 7), 4);
  const beads = Array.from({ length: 18 }, (_, i) => i % 2);
  const lines = stitchInstructions(st, beads, (r) => `${r.n}×${r.color}`);
  assert.match(lines[1].num, /1–2/);
  assert.equal(lines.length, 1 + 1 + 4, 'nagłówek, rzędy 1–2 i rzędy 3–6');
  assert.equal(lines[2].text, '3×0', 'rząd 3: same parzyste kolumny');
});

test('odmiana liczebników', () => {
  assert.equal(plural(1, 'koralik', 'koraliki', 'koralików'), '1 koralik');
  assert.equal(plural(3, 'koralik', 'koraliki', 'koralików'), '3 koraliki');
  assert.equal(plural(12, 'koralik', 'koraliki', 'koralików'), '12 koralików');
  assert.equal(plural(22, 'koralik', 'koraliki', 'koralików'), '22 koraliki');
});

test('tryb ścieg w projekcie: zapis, wypełnianie, wymiary, instrukcja, usuwanie koloru', () => {
  const p = createProject();
  p.mode = 'stitch';
  const back = normalizeProject(JSON.parse(JSON.stringify(p)));
  assert.deepEqual(back.stitch.beads, p.stitch.beads);
  setStitch(p, { kind: 'square', width: 3, rows: 2 });
  p.stitch.beads = [0, 0, 1, 0, 0, 1];
  floodFill(p, {}, 0, 2);
  assert.deepEqual(p.stitch.beads, [2, 2, 1, 2, 2, 1]);
  assert.match(dimensions(p).value, /cm/);
  assert.ok(instructionsText(p).includes('SQUARE / KROSNO PŁASKI'));
  removePaletteColor(p, 1);
  assert.deepEqual(p.stitch.beads, [1, 1, 0, 1, 1, 0]);
  assert.equal(modeApi.stitch.layout(p, {}).cells.length, 6);
});

test('wężyk w silniku ściegów: zawsze rurka 3–16, sąsiedzi wzdłuż spirali także na szwie', () => {
  const st = fixStitch({ kind: 'crochet', form: 'flat', width: 40, rows: 5 });
  assert.equal(st.form, 'tube');
  assert.equal(st.width, 16);
  assert.equal(fixStitch({ kind: 'crochet', width: 1 }).width, 3);
  const l = stitchLayout(fixStitch({ kind: 'crochet', width: 6, rows: 4 }), BEAD);
  assert.equal(l.width, 6.5, 'na obwodzie mieści się 6,5 koralika');
  // Koralik 5 (koniec rzędu 1) i 6 (początek rzędu 2) leżą obok siebie na spirali.
  assert.ok(stitchNeighbors(l, 5).includes(6));
  assert.deepEqual([...stitchNeighbors(l, 7)].sort((a, b) => a - b), [0, 1, 6, 8, 13, 14]);
  // Spirala: każdy koralik o 1/6,5 obrotu dalej i odrobinę wyżej.
  assert.ok(Math.abs(l.cells[13].theta - 2 * Math.PI * 2) < 1e-9);
  assert.ok(l.cells[1].v > l.cells[0].v);
  const lines = stitchInstructions(fixStitch({ kind: 'crochet', width: 3, rows: 2 }), [0, 0, 1, 1, 1, 2], (r) => `${r.n}×${r.color}`);
  assert.deepEqual(lines.slice(1).map((x) => `${x.num}: ${x.text}`), ['1: 1×2', '2–4: 3×1', '5–6: 2×0'], 'od ostatniego koralika');
});

test('wężyka nie ma na liście ściegów; ścieg-wężyk z pliku staje się peyote', () => {
  const p = createProject();
  p.stitch = { ...p.stitch, kind: 'crochet' };
  const back = normalizeProject(JSON.parse(JSON.stringify(p)));
  assert.equal(back.stitch.kind, 'peyote');
  assert.equal(back.stitch.beads.length, stitchCount(back.stitch));
  assert.ok(STITCHES.crochet.ownMode);
  // Wypełnianie w trybie wężyka przechodzi przez szew spirali.
  const q = createBlankProject('tube');
  floodFill(q, {}, 0, 4);
  assert.ok(q.tube.beads.every((c) => c === 4));
});

import { stitchThread, hasThread } from '../js/stitches.js';

test('ścieżka nici: te same kroki co instrukcja, punkty na koralikach', () => {
  for (const kind of Object.keys(STITCHES)) for (const form of ['flat', 'tube']) {
    const st = fixStitch({ kind, form, width: 6, rows: 4 });
    const l = stitchLayout(st, BEAD);
    const steps = stitchThread(st, l);
    if (!hasThread(st)) { assert.equal(steps.length, 0, kind); continue; }
    // Wężyk: instrukcja to kolejność nawlekania, a ścieżka idzie okrążeniami.
    if (kind === 'crochet') assert.deepEqual(steps.map((s) => s.label), ['Okr. 1 — łańcuszek', 'Okr. 2', 'Okr. 3', 'Okr. 4']);
    else {
      const rows = stitchInstructions(st, new Array(stitchCount(st)).fill(0), () => 'x').filter((x) => x.num);
      assert.deepEqual(steps.map((s) => s.label), rows.map((x) => x.num), `${kind} ${form}: nazwy kroków`);
    }
    for (const s of steps) {
      assert.ok(s.path.filter(Boolean).length >= 2, `${kind}: ścieżka ma co najmniej odcinek`);
      for (const q of s.path.filter(Boolean)) assert.ok(q[0] >= -0.5 && q[0] <= l.width + 0.5 && q[1] >= -0.5 && q[1] <= l.height + 0.5, `${kind}: punkt na schemacie`);
    }
    if (form === 'tube') {
      // Linia nie przecina całego schematu w poprzek (przerwa na zawinięciu).
      for (const s of steps) s.path.forEach((q, i) => { const p = s.path[i - 1]; if (q && p) assert.ok(Math.abs(q[0] - p[0]) <= l.period / 2, kind); });
    }
  }
});

test('ścieżka nici peyote: na zmianę nowy koralik i wystający koralik rzędu poniżej', () => {
  const st = fixStitch({ kind: 'peyote', width: 4, rows: 3 });
  const l = stitchLayout(st, BEAD);
  const steps = stitchThread(st, l);
  const at = (r, c) => { const q = l.cells[r * 4 + c]; return [q.x + 0.5, q.y + 0.5]; };
  // Rząd 3 idzie w lewo: kolumna 3 (rząd poniżej), 2 (nowy), 1 (poniżej), 0 (nowy).
  assert.equal(steps[1].label, 'Rz. 3 ←');
  assert.deepEqual(steps[1].path, [at(0, 3), at(1, 2), at(0, 1), at(1, 0)]);
});

import { rawSteps, rawBead } from '../js/stitches.js';

test('RAW płaski: koraliki na przemian poziomo i pionowo, każdy nawleczony raz', () => {
  const st = fixStitch({ kind: 'raw', form: 'tube', width: 5, rows: 3 });
  assert.equal(st.form, 'flat', 'RAW tylko płasko');
  assert.equal(stitchCount(st), 5 * 4 + 6 * 3);
  const l = stitchLayout(st, BEAD);
  assert.equal(l.cells.filter((c) => c.a === 0).length, 20, 'poziome: góra i dół oczek');
  assert.equal(l.cells.filter((c) => c.a === Math.PI / 2).length, 18, 'pionowe: boki');
  const steps = rawSteps(st);
  assert.equal(steps.length, 15);
  const added = steps.flatMap((s) => s.added).sort((a, b) => a - b);
  assert.deepEqual(added, Array.from({ length: stitchCount(st) }, (_, i) => i));
  assert.deepEqual(steps.map((s) => s.added.length).slice(0, 7), [4, 3, 3, 3, 3, 3, 2], 'pierwsze 4, rząd 1 po 3, nowy rząd 3, potem 2');
  for (const s of steps) assert.equal(new Set(s.around).size, 4, 'oczko ma 4 różne koraliki');
  // Rząd 2 idzie w lewo — zaczyna od prawego oczka.
  assert.equal(steps[5].col, 4);
  assert.equal(steps[5].dir, '←');
});

test('RAW płaski: lustro, sąsiedzi, powielanie i przenoszenie wzoru', () => {
  const st = fixStitch({ kind: 'raw', width: 4, rows: 3, mirror: true });
  const n = stitchCount(st);
  for (let id = 0; id < n; id++) {
    const m = stitchMirror(st, id);
    assert.equal(stitchMirror(st, m), id);
    assert.equal(rawBead(st, m).part, rawBead(st, id).part);
  }
  const l = stitchLayout(st, BEAD);
  // Poziomy koralik w środku robótki styka się z 4 pionowymi (rogi dwóch oczek).
  const mid = l.cells.find((c) => c.part === 'h' && c.level === 2 && c.col === 1);
  assert.deepEqual(stitchNeighbors(l, mid.id).map((k) => l.cells[k].part), ['v', 'v', 'v', 'v']);
  // Powielenie pierwszego rzędu oczek nie rusza dolnych koralików.
  const beads = Array.from({ length: n }, (_, i) => i);
  repeatStitchRows(st, beads, 1);
  assert.deepEqual(beads.slice(0, 4), [0, 1, 2, 3]);
  assert.equal(beads[4 + 9], beads[4]);
  // Większa robótka RAW powtarza wzór; z peyote obrazek przenosi się według miejsca.
  const bigger = fixStitch({ kind: 'raw', width: 6, rows: 5 });
  const out = remapBeads(st, beads, bigger);
  assert.equal(out.length, stitchCount(bigger));
  assert.equal(out[0], beads[0]);
  const pey = fixStitch({ kind: 'peyote', width: 8, rows: 6 });
  const half = Array.from({ length: stitchCount(pey) }, (_, i) => (i % 8 < 4 ? 1 : 2));
  const raw = remapBeads(pey, half, fixStitch({ kind: 'raw', width: 8, rows: 6 }));
  const lr = stitchLayout(fixStitch({ kind: 'raw', width: 8, rows: 6 }), BEAD);
  const left = lr.cells.filter((c) => c.x + 0.5 < lr.width * 0.4).map((c) => raw[c.id]);
  assert.ok(left.every((c) => c === 1), 'lewa połowa obrazka zostaje po lewej');
});

import { PARALLEL_PRESETS, parseParallel, parallelBead, parallelRows } from '../js/stitches.js';

test('plecionka równoległa: kształt z tekstu, rzędy różnej długości, nóżki i dwie warstwy', () => {
  assert.deepEqual(parseParallel('2, 3+4 x 5/3 1+1'), [
    { top: 2, bottom: 2, leg: 0 }, { top: 3, bottom: 3, leg: 4 }, { top: 5, bottom: 3, leg: 0 }, { top: 1, bottom: 1, leg: 2 },
  ]);
  const st = fixStitch({ kind: 'parallel', shape: '2 3+4 5', form: 'tube' });
  assert.equal(st.form, 'flat');
  assert.equal(st.shape, '2 3+4 5');
  assert.equal(st.rows, 3);
  assert.equal(stitchCount(st), 2 + 3 + 8 + 5);
  const l = stitchLayout(st, BEAD);
  assert.equal(l.width, 3 + 8, 'najszerszy rząd z nóżkami');
  // Rzędy wyśrodkowane: środek rzędu 1 (2 koraliki) nad środkiem rzędu 3 (5 koralików).
  const mid = (ids) => ids.reduce((a, id) => a + l.cells[id].x, 0) / ids.length;
  assert.equal(mid([0, 1]), mid([13, 14, 15, 16, 17]));
  assert.equal(parallelBead(st, 8).part, 'legL', 'lewa nóżka: 5–8, koralik zwrotny na końcu');
  assert.equal(parallelBead(st, 8).k, 3);
  assert.equal(parallelBead(st, 9).part, 'legR', 'po lewej nóżce prawa');
  // Lustro: koralik 0 ↔ 1, lewa nóżka ↔ prawa.
  const m = { ...st, mirror: true };
  assert.equal(stitchMirror(m, 0), 1);
  assert.equal(stitchMirror(m, 5), 9);
  // Dwie warstwy: każdy rząd ma wierzch i spód, wierzch wyżej w 3D.
  const two = fixStitch({ kind: 'parallel', shape: '3 4/3', layers: 2 });
  assert.equal(stitchCount(two), 3 + 3 + 4 + 3);
  const l2 = stitchLayout(two, BEAD);
  assert.ok(l2.cells.filter((c) => c.layer === 'top').every((c) => c.z > 0));
  assert.ok(l2.cells.filter((c) => c.layer === 'bottom').every((c) => c.z < 0));
  assert.deepEqual(l2.colLabels.map((c) => c.text), ['wierzch', 'spód']);
  const lines = stitchInstructions(two, new Array(stitchCount(two)).fill(0), (r) => `${r.n}x`).filter((x) => x.num).map((x) => x.num);
  assert.deepEqual(lines, ['Rz. 1 spód', 'Rz. 1 wierzch', 'Rz. 2 spód', 'Rz. 2 wierzch']);
  // Każdy gotowy kształt da się wczytać i ma rząd z oczkami.
  for (const pre of Object.values(PARALLEL_PRESETS)) {
    const s = fixStitch({ kind: 'parallel', shape: pre.shape, layers: pre.layers });
    assert.equal(s.shape, pre.shape, pre.name);
    assert.ok(parallelRows(s)[pre.eyes]?.top >= 2, `${pre.name}: oczka`);
  }
});

test('plecionka równoległa: zmiana kształtu zostawia wzór w swoim rzędzie, powielanie rzędów', () => {
  const st = fixStitch({ kind: 'parallel', shape: '3 3' });
  const beads = [1, 2, 1, 5, 6, 5];
  const wider = fixStitch({ ...st, shape: '5 3 3' });
  const out = remapBeads(st, beads, wider);
  assert.deepEqual(out.slice(0, 5), [1, 1, 2, 1, 1], 'szerszy rząd 1: środek zostaje na środku');
  assert.deepEqual(out.slice(5, 8), [5, 6, 5]);
  assert.deepEqual(out.slice(8), [1, 2, 1], 'nowy rząd powtarza wzór od początku');
  const rep = [1, 2, 1, 5, 6, 5, 0, 0, 0, 0, 0];
  const st3 = fixStitch({ kind: 'parallel', shape: '3 3 5' });
  repeatStitchRows(st3, rep, 1);
  assert.deepEqual(rep, [1, 2, 1, 1, 2, 1, 1, 1, 2, 1, 1]);
  // Inny ścieg ↔ plecionka: obrazek przenosi się według miejsca na schemacie.
  const fromPeyote = remapBeads(fixStitch({ kind: 'square', width: 3, rows: 2 }), [1, 1, 1, 2, 2, 2], st);
  assert.deepEqual(fromPeyote, [1, 1, 1, 2, 2, 2]);
});

import { prawSteps } from '../js/stitches.js';

test('PRAW/CRAW: bok po boku, każdy koralik nawleczony raz, ścieżka przez ten sam koralik co instrukcja', () => {
  for (const sides of [3, 4, 5, 6]) {
    const st = fixStitch({ kind: 'praw', sides, rows: 3 });
    const steps = prawSteps(st);
    assert.equal(steps.length, 1 + 3 * (sides + 1), `PRAW-${sides}: podłoga + boki + sufit w każdej klatce`);
    const added = steps.flatMap((s) => s.added).sort((a, b) => a - b);
    assert.deepEqual(added, Array.from({ length: stitchCount(st) }, (_, i) => i), `PRAW-${sides}: każdy koralik raz`);
    const sizes = steps.filter((s) => s.part === 'side' && s.cage === 0).map((s) => s.added.length);
    assert.deepEqual(sizes, [3, ...Array(sides - 2).fill(2), 1], 'pierwszy bok 3 koraliki, środkowe 2, ostatni 1');
    // Bok to oczko: nić przechodzi przez 4 różne koraliki (podłoga, 2 ściany, sufit).
    for (const s of steps.filter((x) => x.part === 'side')) assert.equal(new Set(s.through.slice(0, 4).map(([id]) => id)).size, 4);
    // Nić przechodzi tylko przez koraliki, które już są albo właśnie je nawlekasz.
    const have = new Set();
    for (const s of steps) {
      s.added.forEach((id) => have.add(id));
      for (const [id] of s.through) assert.ok(have.has(id), `PRAW-${sides} ${s.label}: koralik ${id} już jest`);
    }
  }
  // CRAW: pierwszy bok — w górę ścianą 2, w lewo przez sufit 1, w dół ścianą 1, przez podłogę 1 i 2.
  const st = fixStitch({ kind: 'praw', sides: 4, rows: 2 });
  assert.deepEqual(prawSteps(st)[1].through, [[5, 1], [8, -1], [4, -1], [0, 1], [1, 1]]);
  assert.ok(hasThread(st));
});

test('wycięty kształt w brick i peyote: podpowiedzi „Brzeg” przy zmniejszeniach i zwiększeniach', () => {
  const lines = (st, beads) => stitchInstructions(st, beads, (r) => `${r.n}×${r.color}`).filter((l) => l.num);
  // Prostokąt bez wycięcia: żadnych podpowiedzi.
  for (const kind of ['brick', 'peyote']) {
    const st = fixStitch({ kind, width: 8, rows: 4 });
    assert.ok(lines(st, new Array(stitchCount(st)).fill(1)).every((l) => !l.text.includes('Brzeg')), kind);
  }
  // Brick: romb — rzędy 4–6 wcięte; w rzędzie 4 (←) start z prawej bez zwiększenia, koniec z lewej o 1 mostek wcześniej.
  const st = fixStitch({ kind: 'brick', width: 8, rows: 6 });
  const b = new Array(48).fill(1);
  const cut = (r, cs) => cs.forEach((c) => { b[r * 8 + c] = -1; });
  cut(3, [0, 7]); cut(4, [0, 1, 6, 7]); cut(5, [0, 1, 2, 5, 6, 7]);
  const l = lines(st, b);
  assert.ok(!l[1].text.includes('Brzeg') && !l[2].text.includes('Brzeg'));
  assert.match(l[3].text, /Brzeg: początek bez zwiększenia.*zmniejszenie na końcu: skończ rząd 1 mostek przed brzegiem/);
  // Brick: rząd 1 krótszy z prawej o 3, rząd 2 wcięty o 2 z lewej (koniec rzędu ←) i wystający z prawej o 4 poza ostatni mostek.
  const b2 = new Array(24).fill(1);
  [8, 9].forEach((i) => { b2[i] = -1; });
  [5, 6, 7].forEach((i) => { b2[i] = -1; });
  const l2 = lines(fixStitch({ kind: 'brick', width: 8, rows: 3 }), b2);
  assert.match(l2[1].text, /zwiększenie na początku o 4 koraliki: 2 koraliki na pierwszy mostek, a 3 koraliki wystające dalej dorób jak ladder.*zmniejszenie na końcu: skończ rząd 2 mostki/);
  // Peyote: rząd 7 węższy o 1 koralik z obu stron.
  const sp = fixStitch({ kind: 'peyote', width: 10, rows: 5 });
  const p = new Array(50).fill(1);
  [30, 31, 32, 38, 39].forEach((i) => { p[i] = -1; });
  const lp = lines(sp, p);
  assert.equal(lp[5].num, 'Rz. 7 ←');
  assert.match(lp[5].text, /zmniejszenie na początku o 1 koralik: nie dodawaj go.*zmniejszenie na końcu o 1 koralik/);
  // W rurce brzegów nie ma.
  const tube = fixStitch({ kind: 'brick', form: 'tube', width: 8, rows: 6 });
  assert.ok(lines(tube, b).every((x) => !x.text.includes('Brzeg')));
});

test('wężyk: ścieżka szydełka po spirali, kreski do koralika okrążenie niżej', () => {
  const st = fixStitch({ kind: 'crochet', width: 6, rows: 5 });
  const l = stitchLayout(st, BEAD);
  const steps = stitchThread(st, l);
  const at = (id) => [l.cells[id].x + 0.5, l.cells[id].y + 0.5];
  assert.equal(steps.length, 5);
  // Okrążenie 3 zaczyna się od ostatniego koralika okrążenia 2 i idzie przez koraliki 12–17.
  const pts = steps[2].path.filter(Boolean);
  assert.deepEqual(pts[0], at(11));
  assert.deepEqual(pts.slice(1), [12, 13, 14, 15, 16, 17].map(at));
  // Ostatni koralik okrążenia leży tuż obok pierwszego koralika następnego (spirala bez skoku).
  for (let r = 0; r < 4; r++) {
    const a = l.cells[r * 6 + 5], b = l.cells[(r + 1) * 6];
    const dx = Math.abs(a.x - b.x), wrap = Math.min(dx, l.period - dx);
    assert.ok(wrap <= 1.01 && Math.abs(a.y - b.y) === 1, `okrążenie ${r + 1} → ${r + 2}`);
  }
  // Kreski: od nowego koralika do koralika 6 wcześniej (okrążenie niżej), bez przecinania schematu na szwie.
  assert.equal(steps[0].dashed.length, 0, 'łańcuszek nie ma kresek');
  for (const d of steps[2].dashed) {
    assert.ok(Math.abs(d[0][0] - d[1][0]) < l.period / 2);
    assert.equal(d[1][1] - d[0][1], 1, 'kreska w dół o okrążenie');
  }
  assert.ok(steps[2].dashed.length >= 5);
});

test('wężyk igłą: kółko, potem zygzak przez nowy koralik i następny koralik okrążenia niżej; instrukcja okrążeniami', () => {
  const st = fixStitch({ kind: 'crochet', width: 4, rows: 5, method: 'needle' });
  assert.equal(st.method, 'needle');
  assert.equal(fixStitch({ kind: 'crochet', width: 4, rows: 5 }).method, 'crochet', 'domyślnie szydełko');
  const l = stitchLayout(st, BEAD);
  const steps = stitchThread(st, l);
  const at = (id) => [l.cells[id].x + 0.5, l.cells[id].y + 0.5];
  assert.equal(steps.length, 5);
  assert.equal(steps[0].label, 'Okr. 1 — kółko');
  assert.deepEqual(steps[0].path.filter(Boolean), [0, 1, 2, 3, 0].map(at));
  // Okrążenie 3: igła wychodzi z koralika 3, potem 8 → 4, 9 → 5, 10 → 6, 11 → 7.
  assert.deepEqual(steps[2].path.filter(Boolean), [3, 8, 4, 9, 5, 10, 6, 11, 7].map(at));
  // Nowy koralik leży w szczelinie: koralik, z którego wychodzi nić, i ten, przez który przechodzi, to jego sąsiedzi pod nim.
  for (let i = 8; i < 12; i++) {
    const n = l.neighbors[i];
    assert.ok(n.includes(i - 4) && n.includes(i - 5), `koralik ${i}`);
  }
  // Instrukcja: okrążenie po okrążeniu, w kolejności dodawania (nie od końca jak przy szydełku), te same nazwy co ścieżka.
  const beads = Array.from({ length: 20 }, (_, i) => (i < 4 ? 1 : 2));
  const lines = stitchInstructions(st, beads, (r) => `${r.n}×${r.color}`);
  assert.equal(lines[0].head, 'Wężyk igłą (bez szydełka)');
  const rows = lines.filter((x) => x.num);
  assert.deepEqual(rows.map((x) => x.num), steps.map((s) => s.label));
  assert.match(rows[0].text, /^4×1 — zamknij w kółko/);
  assert.match(rows[1].text, /^4×2 — po każdym koraliku/);
});

test('przejście do rzędu wyżej: opis i kółko na koraliku, z którego wychodzi nić', () => {
  const at = (l, W) => (r, c) => { const q = l.cells[r * W + c]; return [q.x + 0.5, q.y + 0.5]; };
  // Peyote parzyste: rząd zaczyna się od koralika, na którym skończył się poprzedni.
  const st = fixStitch({ kind: 'peyote', width: 14, rows: 18 });
  const l = stitchLayout(st, BEAD);
  const steps = stitchThread(st, l);
  assert.match(steps[0].tip, /Nawlecz 14 koralików rzędów 1–2/);
  for (let i = 1; i < steps.length; i++) {
    const prev = steps[i - 1].path.filter(Boolean);
    assert.deepEqual(steps[i].mark, prev[prev.length - 1], `${steps[i].label}: kółko tam, gdzie skończył się poprzedni rząd`);
    assert.deepEqual(steps[i].path[0], steps[i].mark, 'linia zaczyna się od tego koralika');
    assert.match(steps[i].tip, /^Przejście do rzędu wyżej: .*Zawróć/);
  }
  assert.match(steps[1].tip, /w lewo/);
  assert.match(steps[2].tip, /w prawo/);
  // Peyote nieparzyste: w rzędach ← pierwszy koralik zahacza się o nitkę na brzegu niżej.
  const so = fixStitch({ kind: 'peyote', width: 7, rows: 6 });
  const lo = stitchLayout(so, BEAD);
  const odd = stitchThread(so, lo);
  const r3 = odd[1];
  assert.equal(r3.label, 'Rz. 3 ←');
  assert.match(r3.tip, /nieparzysta liczba kolumn.*zahacz/);
  assert.deepEqual(r3.path[0], at(lo, 7)(0, 6), 'nić wychodzi z ostatniego nawleczonego koralika');
  assert.deepEqual(r3.path[1], at(lo, 7)(1, 6), 'nowy koralik na brzegu');
  assert.ok(r3.path[2][0] > r3.path[1][0] && r3.path[2][1] > r3.path[1][1], 'pętelka na zewnątrz i w dół');
  assert.match(odd[2].tip, /Zawróć/, 'rząd → zawraca zwyczajnie');
  for (const s of odd) for (const q of s.path.filter(Boolean)) assert.ok(q[0] <= lo.width + 0.5 && q[1] <= lo.height + 0.5);
  // Square: przed nowym rzędem nić wraca przez cały rząd poniżej (przerywana), kółko na lewym koraliku.
  const sq = fixStitch({ kind: 'square', width: 5, rows: 3 });
  const ls = stitchLayout(sq, BEAD);
  const s2 = stitchThread(sq, ls)[1];
  assert.deepEqual(s2.dashed[0], [4, 3, 2, 1, 0].map((c) => at(ls, 5)(0, c)));
  assert.deepEqual(s2.mark, at(ls, 5)(0, 0));
  // Brick i herringbone mają opis przejścia, w rurce — step up / zamknięcie okrążenia.
  for (const kind of ['brick', 'herringbone']) {
    assert.match(stitchThread(fixStitch({ kind, width: 6, rows: 3 }), stitchLayout(fixStitch({ kind, width: 6, rows: 3 }), BEAD))[1].tip, /Przejście do rzędu wyżej/);
    const tb = fixStitch({ kind, form: 'tube', width: 6, rows: 3 });
    assert.match(stitchThread(tb, stitchLayout(tb, BEAD))[1].tip, /Na końcu okrążenia/);
  }
});
