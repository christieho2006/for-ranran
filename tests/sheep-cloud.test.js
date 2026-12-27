import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SHEEP_COUNT,
  SHEEP_GROUPS,
  buildSheepCloud,
} from '../src/lib/sheep-cloud.js';

test('sheep cloud has one target for every point in the site tree', () => {
  const cloud = buildSheepCloud();
  assert.equal(cloud.count, SHEEP_COUNT);
  assert.equal(cloud.count, 40090);
  assert.equal(cloud.positions.length, cloud.count * 3);
  assert.equal(cloud.colors.length, cloud.count * 3);
  assert.equal(cloud.frontColors.length, cloud.count * 3);
  assert.equal(cloud.backColors.length, cloud.count * 3);
  assert.equal(cloud.groups.length, cloud.count);
});

test('sheep cloud keeps the reference silhouette and semantic morph groups', () => {
  const cloud = buildSheepCloud();
  const counts = new Array(9).fill(0);
  for (const group of cloud.groups) counts[group] += 1;
  assert.deepEqual(counts, [8645, 8403, 6783, 98, 0, 0, 1064, 14305, 792]);
  assert.equal(SHEEP_GROUPS.BODY, 0);
  assert.equal(SHEEP_GROUPS.HORN, 7);
  assert.equal(SHEEP_GROUPS.AURA, 8);
});

test('sheep cloud is finite, coloured, and sits in the tree stage bounds', () => {
  const cloud = buildSheepCloud();
  for (const value of cloud.positions) assert.ok(Number.isFinite(value));
  for (const field of ['colors', 'frontColors', 'backColors']) {
    for (const value of cloud[field]) {
      assert.ok(Number.isFinite(value) && value >= 0 && value <= 1);
    }
  }
  assert.ok(cloud.bounds.min[0] < -2.5);
  assert.ok(cloud.bounds.max[0] > 2.8);
  assert.ok(cloud.bounds.min[1] < -3);
  assert.ok(cloud.bounds.max[1] > 3.2);
  // Front/back view widths give the cloud real barrel depth, not a flat card.
  assert.ok(cloud.bounds.min[2] < -1.8);
  assert.ok(cloud.bounds.max[2] > 1.8);
});

test('front and back views carry their own real sampled colours', () => {
  const cloud = buildSheepCloud();
  let frontDiffers = 0;
  let backDiffers = 0;
  for (let index = 0; index < cloud.count; index += 1) {
    if (cloud.frontColors[index * 3] !== cloud.colors[index * 3]) frontDiffers += 1;
    if (cloud.backColors[index * 3] !== cloud.colors[index * 3]) backDiffers += 1;
  }
  assert.ok(frontDiffers > cloud.count * 0.15);
  assert.ok(backDiffers > cloud.count * 0.15);
});

test('blessing anchors are evenly available on the camera-facing wool body', () => {
  const cloud = buildSheepCloud();
  assert.equal(cloud.anchors.length, 480 * 3);
  for (let index = 0; index < cloud.anchors.length; index += 3) {
    assert.ok(Number.isFinite(cloud.anchors[index]));
    assert.ok(Number.isFinite(cloud.anchors[index + 1]));
    assert.ok(Number.isFinite(cloud.anchors[index + 2]));
    assert.ok(cloud.anchors[index + 1] < 0.55, 'anchor is on wool, not the face/horn');
    assert.ok(cloud.anchors[index + 2] > 0.1, 'anchor faces the viewer');
  }
});

test('sheep silhouette puts the head, horn and legs around the cloud body', () => {
  const cloud = buildSheepCloud();
  const meanY = (group) => {
    let total = 0;
    let count = 0;
    for (let index = 0; index < cloud.count; index += 1) {
      if (cloud.groups[index] === group) {
        total += cloud.positions[index * 3 + 1];
        count += 1;
      }
    }
    return total / count;
  };
  assert.ok(
    meanY(SHEEP_GROUPS.HEAD) > meanY(SHEEP_GROUPS.BODY) + 1,
    'head should sit above the body',
  );
  assert.ok(
    meanY(SHEEP_GROUPS.HORN) > meanY(SHEEP_GROUPS.BODY) + 1,
    'the big spiral horn should crown the wool',
  );
  assert.ok(
    meanY(SHEEP_GROUPS.LEGS) < meanY(SHEEP_GROUPS.BODY) - 0.5,
    'legs should sit below the body',
  );
});

test('the white head is a rounded cone narrower than the wool body and horn', () => {
  const cloud = buildSheepCloud();
  const span = (group, axis) => {
    let min = Infinity;
    let max = -Infinity;
    for (let index = 0; index < cloud.count; index += 1) {
      if (cloud.groups[index] !== group) continue;
      const value = cloud.positions[index * 3 + axis];
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
    return max - min;
  };
  const headX = span(SHEEP_GROUPS.HEAD, 0);
  const headZ = span(SHEEP_GROUPS.HEAD, 2);
  assert.ok(headX < span(SHEEP_GROUPS.BODY, 0) * 0.6, 'side head is narrower than body');
  assert.ok(headX < span(SHEEP_GROUPS.HORN, 0) * 0.6, 'side head is narrower than horn');
  assert.ok(headZ < span(SHEEP_GROUPS.BODY, 2) * 0.85, 'front head is narrower than body');
  assert.ok(headZ < span(SHEEP_GROUPS.HORN, 2) * 0.75, 'front head is narrower than horn');
  const bandZ = (low, high) => {
    let min = Infinity;
    let max = -Infinity;
    for (let index = 0; index < cloud.count; index += 1) {
      if (cloud.groups[index] !== SHEEP_GROUPS.HEAD) continue;
      const y = cloud.positions[index * 3 + 1];
      if (y < low || y > high) continue;
      const z = cloud.positions[index * 3 + 2];
      min = Math.min(min, z);
      max = Math.max(max, z);
    }
    return max - min;
  };
  assert.ok(bandZ(2.15, 3) < bandZ(0.3, 1.3) * 0.8, 'crown tapers toward a rounded cone');
});

test('sheep cloud is deterministic so the morph repeats exactly', () => {
  const first = buildSheepCloud();
  const second = buildSheepCloud();
  assert.equal(first.positions[12345], second.positions[12345]);
  assert.equal(first.colors[4321], second.colors[4321]);
  assert.equal(first.groups[40089], second.groups[40089]);
  assert.deepEqual(first.bounds, second.bounds);
});
