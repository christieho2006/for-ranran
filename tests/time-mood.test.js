import test from 'node:test';
import assert from 'node:assert/strict';

import { TIME_MOODS, timeMoodForDate, timeMoodForHour, timeMoodLabel } from '../src/lib/time-mood.js';

test('time-of-day mood boundaries are local and cover the whole day', () => {
  assert.equal(timeMoodForHour(5), 'dawn');
  assert.equal(timeMoodForHour(7), 'dawn');
  assert.equal(timeMoodForHour(8), 'day');
  assert.equal(timeMoodForHour(15), 'day');
  assert.equal(timeMoodForHour(16), 'dusk');
  assert.equal(timeMoodForHour(19), 'dusk');
  assert.equal(timeMoodForHour(20), 'night');
  assert.equal(timeMoodForHour(4), 'night');
  assert.equal(timeMoodForHour(24), 'night');
});

test('moods have human labels and can be derived from a date', () => {
  assert.equal(timeMoodLabel('night'), TIME_MOODS.night.label);
  assert.equal(timeMoodLabel('missing'), '暮色');
  assert.equal(timeMoodForDate(new Date(2026, 11, 25, 17, 30)), 'dusk');
  assert.equal(timeMoodForDate(new Date(2026, 11, 25, 23, 30)), 'night');
});

