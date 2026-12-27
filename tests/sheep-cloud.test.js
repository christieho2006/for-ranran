import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SHEEP_COUNT,
  SHEEP_GROUPS,
  SHEEP_RANGES,
  buildSheepCloud,
} from '../src/lib/sheep-cloud.js';

test('sheep cloud has one target for every point in the site tree', () => {
  const cloud = buildSheepCloud();
  assert.equal(cloud.count, SHEEP_COUNT);
  assert.equal(cloud.count, 40090);
  assert.equal(cloud.positions.length, cloud.count * 3);
  assert.equal(cloud.colors.length, cloud.count * 3);
  assert.equal(cloud.groups.length, cloud.count);
});

test('sheep cloud uses the nine morph groups at the expected counts', () => {
  const cloud = buildSheepCloud();
  const counts = new Array(9).fill(0);
  for (const group of cloud.groups) counts[group] += 1;
  assert.deepEqual(counts, [22410, 6500, 5000, 300, 300, 350, 900, 2590, 1740]);
  assert.equal(SHEEP_RANGES.horn[1], SHEEP_COUNT);
  assert.equal(SHEEP_GROUPS.BODY, 0);
  assert.equal(SHEEP_GROUPS.HORN, 7);
  assert.equal(SHEEP_GROUPS.AURA, 8);
});

test('sheep cloud is finite, coloured, and sits in the tree stage bounds', () => {
  const cloud = buildSheepCloud();
  for (const value of cloud.positions) assert.ok(Number.isFinite(value));
  for (const value of cloud.colors) assert.ok(Number.isFinite(value) && value >= 0 && value <= 1);
  assert.ok(cloud.bounds.min[0] < -2.8);
  assert.ok(cloud.bounds.max[0] > 2.8);
  assert.ok(cloud.bounds.min[1] < -3);
  assert.ok(cloud.bounds.max[1] > 2.8);
  assert.ok(cloud.bounds.min[2] < -2);
  assert.ok(cloud.bounds.max[2] > 2);
});

test('sheep silhouette puts the head and horn high above the wool body', () => {
  const cloud = buildSheepCloud();
  const meanY = (start, end) => {
    let total = 0;
    for (let index = start; index < end; index += 1) {
      total += cloud.positions[index * 3 + 1];
    }
    return total / (end - start);
  };
  assert.ok(
    meanY(...SHEEP_RANGES.head) > meanY(...SHEEP_RANGES.body) + 1,
    'head should sit above the body',
  );
  assert.ok(
    meanY(...SHEEP_RANGES.horn) > meanY(...SHEEP_RANGES.body) + 0.7,
    'horns should crown the head',
  );
  assert.ok(
    meanY(...SHEEP_RANGES.legs) < meanY(...SHEEP_RANGES.body) - 0.5,
    'legs should sit below the body',
  );
});

test('sheep cloud is deterministic so the morph repeats exactly', () => {
  const first = buildSheepCloud();
  const second = buildSheepCloud();
  assert.equal(first.positions[12345], second.positions[12345]);
  assert.equal(first.colors[4321], second.colors[4321]);
  assert.equal(first.groups[40089], second.groups[40089]);
  assert.deepEqual(first.bounds, second.bounds);
});
