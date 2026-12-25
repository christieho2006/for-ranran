import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CONSTELLATIONS,
  constellationLinePoints,
  getConstellation,
  pickConstellationBlessing,
} from '../src/lib/constellations.js';

test('there are three playable constellations with valid board positions', () => {
  assert.deepEqual(CONSTELLATIONS.map((shape) => shape.id), ['heart', 'tree', 'star']);
  for (const shape of CONSTELLATIONS) {
    assert.ok(shape.nodes.length >= 10);
    for (const [x, y] of shape.nodes) {
      assert.ok(x >= 0 && x <= 100);
      assert.ok(y >= 0 && y <= 100);
    }
    assert.ok(shape.blessings.length >= 3);
  }
});

test('line progress follows the numbered path and closes only on completion', () => {
  const heart = getConstellation('heart');
  assert.equal(constellationLinePoints(heart, 0), '');
  assert.equal(constellationLinePoints(heart, 2).split(' ').length, 2);
  const complete = constellationLinePoints(heart, heart.nodes.length, true).split(' ');
  assert.equal(complete.length, heart.nodes.length + 1);
  assert.equal(complete[0], complete.at(-1));
});

test('blessing selection is deterministic for a supplied random source', () => {
  const shape = getConstellation('star');
  assert.equal(pickConstellationBlessing(shape, () => 0), shape.blessings[0]);
  assert.equal(pickConstellationBlessing(shape, () => 0.9999), shape.blessings.at(-1));
});

