import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY, createProject, createBlankProject, normalizeProject, modeApi, floodFill, repeatPattern,
  mirrorStrand, resizeStrand, resizeTube, resizeFigure, hollow, removePaletteColor, usage, instructions, instructionsText,
  dimensions, baseBead,
} from '../js/model.js';
import { BEAD_TYPES, SHAPES, beadsPerGram } from '../js/beads.js';

test('przykładowy projekt jest poprawny po zapisie i odczycie', () => {
  const p = createProject();
  const back = normalizeProject(JSON.parse(JSON.stringify(p)));
  assert.deepEqual(back.strand.beads, p.strand.beads);
  assert.deepEqual(back.figure.voxels, p.figure.voxels);
});

test('naszyjnik: symetria odbija koralik względem środka', () => {
  const p = createBlankProject('strand');
  assert.equal(modeApi.strand.mirror(p, 0), 299);
  p.strand.symmetric = false;
  assert.equal(modeApi.strand.mirror(p, 0), null);
});

test('naszyjnik: powielanie i lustro', () => {
  const p = createBlankProject('strand');
  p.strand.beads[0] = 1; p.strand.beads[1] = 2;
  repeatPattern(p, 3);
  assert.deepEqual(p.strand.beads.slice(0, 7), [1, 2, 0, 1, 2, 0, 1]);
  mirrorStrand(p);
  assert.equal(p.strand.beads[299], p.strand.beads[0]);
});

test('wężyk: układ ma przesunięcie o pół koralika na rząd', () => {
  const p = createBlankProject('tube');
  const { cells } = modeApi.tube.layout(p, {});
  const C = p.tube.around;
  assert.equal(cells[0].x, 0);
  assert.equal(cells[C].x, C); // drugi rząd zaczyna się pół koralika wcześniej, zawinięty
  assert.equal(cells[C + 1].x, 0.5);
});

test('wężyk: zmiana obwodu zachowuje wzór', () => {
  const p = createBlankProject('tube');
  p.tube.beads[0] = 3;
  resizeTube(p, 8, 10);
  assert.equal(p.tube.beads.length, 80);
  assert.equal(p.tube.beads[0], 3);
});

test('wypełnianie zatrzymuje się na innym kolorze', () => {
  const p = createBlankProject('strand');
  p.strand.beads[5] = 1;
  floodFill(p, {}, 0, 2);
  assert.deepEqual(p.strand.beads.slice(0, 6), [2, 2, 2, 2, 2, 1]);
  assert.equal(p.strand.beads[6], 0);
});

test('figurka: wydrążanie zostawia tylko powierzchnię', () => {
  const p = createBlankProject('figure');
  resizeFigure(p, 3, 3, 3);
  p.figure.voxels.fill(0);
  assert.equal(hollow(p.figure), 1);
  assert.equal(p.figure.voxels[13], EMPTY);
});

test('usunięcie koloru przenumerowuje koraliki', () => {
  const p = createBlankProject('strand');
  p.strand.beads[0] = 2; p.strand.beads[1] = 1;
  removePaletteColor(p, 1);
  assert.equal(p.strand.beads[0], 1);
  assert.equal(p.strand.beads[1], 0);
});

test('zużycie i instrukcja', () => {
  const p = createProject();
  assert.equal(usage(p).total, 300);
  const lines = instructions(p);
  assert.ok(lines[0].head);
  p.mode = 'figure';
  assert.ok(instructionsText(p).includes('Warstwa 1'));
  p.mode = 'tube';
  assert.ok(instructionsText(p).includes('KOLEJNOŚĆ NAWLEKANIA'));
});

test('stary projekt z jednym rozmiarem dostaje ten rozmiar w każdym kolorze', () => {
  const old = createProject();
  delete old.version;
  old.beadSize = '8/0';
  old.palette.forEach((c) => { delete c.bead; });
  const p = normalizeProject(JSON.parse(JSON.stringify(old)));
  assert.equal(p.beadSize, undefined);
  assert.ok(p.palette.every((c) => c.bead === 'round-8'));
  assert.equal(p.version, 2);
});

test('nieznany typ koralika zamienia się na domyślny', () => {
  const raw = createProject();
  raw.palette[0].bead = 'nie-ma-takiego';
  assert.equal(normalizeProject(raw).palette[0].bead, 'round-11');
});

test('mieszane koraliki: długość sznurka i waga liczone dla każdego typu', () => {
  const p = createBlankProject('strand');
  resizeStrand(p, 10);
  p.palette[1].bead = 'bugle-6';
  p.strand.beads = [0, 0, 0, 0, 0, 1, 1, 1, 1, 1];
  // 5 × 1,4 mm + 5 × 6 mm = 37 mm
  assert.equal(dimensions(p).value, '3.7 cm');
  const u = usage(p);
  const bugles = u.rows.find((r) => r.color === 1);
  assert.ok(bugles.grams > u.rows.find((r) => r.color === 0).grams, 'rurki ważą więcej niż drobne koraliki');
  assert.ok(instructionsText(p).includes('Rurka 6 mm'));
});

test('każdy typ koralika ma sensowne wymiary i szacowaną wagę', () => {
  for (const [id, t] of Object.entries(BEAD_TYPES)) {
    assert.ok(SHAPES[t.shape], `${id}: znany kształt`);
    assert.ok(t.d > 0 && t.h > 0 && t.hole > 0 && t.hole < t.d, `${id}: wymiary`);
    const n = beadsPerGram(id);
    assert.ok(Number.isFinite(n) && n >= 1 && n < 2000, `${id}: ${n} szt./g`);
  }
  assert.equal(beadsPerGram('round-11'), 110);
  assert.ok(beadsPerGram('round-15') > beadsPerGram('round-11'));
  assert.ok(beadsPerGram('bugle-12') < beadsPerGram('bugle-3'));
});

test('siatka wężyka opiera się na najczęstszym koraliku', () => {
  const p = createBlankProject('tube');
  p.palette[0].bead = 'delica-11';
  assert.equal(baseBead(p).label, 'Delica 11/0 (DB)');
});

test('schemat naszyjnika: odstęp między wierszami i nitka łącząca wiersze', () => {
  const p = createBlankProject('strand');
  const lay = modeApi.strand.layout(p);
  const wrap = p.strand.wrap;
  assert.ok(lay.cells[wrap].y - lay.cells[0].y > 1.2, 'wiersze rozsunięte');
  assert.equal(lay.links.length, Math.ceil(p.strand.count / wrap) - 1);
  const [first] = lay.links;
  assert.deepEqual(first[0], [lay.cells[wrap - 1].x + 0.5, lay.cells[wrap - 1].y + 0.5], 'z ostatniego koralika wiersza');
  assert.deepEqual(first.at(-1), [lay.cells[wrap].x + 0.5, lay.cells[wrap].y + 0.5], 'do pierwszego koralika następnego');
  assert.ok(lay.cells.every((c) => c.y + 1 <= lay.height + 1e-9));
});

import { threadAt } from '../js/model.js';

test('ścieżka nici w trybie „Wężyk”: okrążenia wężyka, nie ściegu', () => {
  const p = createProject();
  p.mode = 'tube';
  const t = threadAt(p, { threadStep: 1 });
  assert.equal(t.count, p.tube.rows);
  assert.equal(t.label, 'Okr. 2');
  assert.ok(t.dashed.length > 0);
  assert.ok(modeApi.tube.layout(p, { thread: true, threadStep: 0 }).thread);
  assert.equal(modeApi.tube.layout(p, { thread: false }).thread, null);
});

test('wężyk: technika zapisuje się z projektem, stare pliki to szydełko', () => {
  const p = createProject();
  p.tube.method = 'needle';
  assert.equal(normalizeProject(JSON.parse(JSON.stringify(p))).tube.method, 'needle');
  const old = JSON.parse(JSON.stringify(p));
  delete old.tube.method;
  assert.equal(normalizeProject(old).tube.method, 'crochet');
  p.mode = 'tube';
  assert.equal(threadAt(p, { threadStep: 0 }).label, 'Okr. 1 — kółko');
  assert.match(instructionsText(p), /WĘŻYK IGŁĄ/);
});
