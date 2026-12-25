import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CAMPAIGN_TAG,
  DEFAULT_NAME,
  MAX_MESSAGE,
  charLength,
  makeCardPayload,
  parseStarEvent,
  pickRandomCard,
  validateDraft,
} from '../src/lib/star-events.js';

const id = 'a'.repeat(64);
const pubkey = 'b'.repeat(64);

function event(payload, overrides = {}) {
  return {
    id,
    pubkey,
    kind: 30078,
    created_at: 1790000000,
    tags: [
      ['d', 'test-d'],
      ['t', CAMPAIGN_TAG],
      ['client', 'domi-reran-star-tree'],
    ],
    content: JSON.stringify(payload),
    ...overrides,
  };
}

test('name is optional and whitespace is normalized', () => {
  const result = validateDraft({ name: '  小  星  ', message: '  然然，圣诞快乐！  ' });
  assert.equal(result.ok, true);
  assert.deepEqual(result.value, {
    name: '小 星',
    message: '然然，圣诞快乐！',
    accent: 'amber',
    ornament: 'star',
  });
  assert.equal(validateDraft({ message: '圣诞快乐' }).value.name, DEFAULT_NAME);
});

test('emoji are counted as single characters', () => {
  assert.equal(charLength('一颗🌟'), 3);
  const result = validateDraft({ message: '✨'.repeat(MAX_MESSAGE) });
  assert.equal(result.ok, true);
  assert.equal(validateDraft({ message: '✨'.repeat(MAX_MESSAGE + 1) }).ok, false);
});

test('too-short and too-long greetings are rejected with field errors', () => {
  const tooShort = validateDraft({ message: ' 好 ' });
  assert.equal(tooShort.ok, false);
  assert.match(tooShort.errors.message, /至少/);
  const tooLong = validateDraft({ name: '一'.repeat(17), message: '一'.repeat(MAX_MESSAGE + 1) });
  assert.equal(tooLong.ok, false);
  assert.ok(tooLong.errors.name);
  assert.ok(tooLong.errors.message);
});

test('control characters are cleaned and excess blank lines are collapsed', () => {
  const result = validateDraft({ message: '第一行\u0000\r\n\r\n\r\n\r\n第二行\t' });
  assert.equal(result.ok, true);
  assert.equal(result.value.message, '第一行\n\n第二行');
});

test('a complete card event is parsed into safe renderable data', () => {
  const card = parseStarEvent(event(makeCardPayload({
    name: '椰蓉',
    message: '愿你被星星温柔照亮。',
    accent: 'peach',
  })));
  assert.equal(card.type, 'card');
  assert.equal(card.name, '椰蓉');
  assert.equal(card.message, '愿你被星星温柔照亮。');
  assert.equal(card.accent, 'peach');
  assert.equal(card.ornament, 'star');
  assert.equal(card.createdAt, 1790000000000);
});

test('ornament choices are validated and older cards default to a star', () => {
  assert.equal(validateDraft({ message: '圣诞快乐', ornament: 'bell' }).value.ornament, 'bell');
  assert.equal(validateDraft({ message: '圣诞快乐', ornament: 'not-a-shape' }).value.ornament, 'star');

  const bellCard = parseStarEvent(event(
    makeCardPayload({ name: 'A', message: '圣诞快乐', accent: 'amber', ornament: 'snowflake' }),
  ));
  assert.equal(bellCard.ornament, 'snowflake');

  const legacy = event({ v: 1, type: 'card', name: 'A', message: '圣诞快乐', accent: 'amber' });
  assert.equal(parseStarEvent(legacy).ornament, 'star');
});

test('light events are accepted without needing a name or message', () => {
  const light = parseStarEvent(event({ v: 1, type: 'light' }));
  assert.deepEqual(light, {
    id,
    pubkey,
    createdAt: 1790000000000,
    type: 'light',
  });
});

test('events from another campaign, kind or malformed content are rejected', () => {
  const good = event(makeCardPayload({ name: 'A', message: '圣诞快乐', accent: 'amber' }));
  assert.equal(parseStarEvent(good, 'another-campaign'), null);
  assert.equal(parseStarEvent({ ...good, kind: 1 }), null);
  assert.equal(parseStarEvent({ ...good, content: 'not-json' }), null);
  assert.equal(parseStarEvent({ ...good, content: JSON.stringify({ v: 99, type: 'card' }) }), null);
  assert.equal(parseStarEvent(event({ v: 1, type: 'card', name: 'A', message: 'x' })), null);
  assert.equal(parseStarEvent({ ...good, tags: [['t', 'wrong-tag']] }), null);
});

test('overlong or malformed names are not rendered', () => {
  const longName = event({ v: 1, type: 'card', name: '一'.repeat(17), message: '圣诞快乐', accent: 'amber' });
  assert.equal(parseStarEvent(longName), null);
  const missingName = event({ v: 1, type: 'card', message: '圣诞快乐', accent: 'amber' });
  assert.equal(parseStarEvent(missingName).name, DEFAULT_NAME);
});

test('random card selection avoids an immediate repeat when possible', () => {
  const cards = [{ id: 'one' }, { id: 'two' }];
  assert.equal(pickRandomCard(cards, 'one', () => 0).id, 'two');
  assert.equal(pickRandomCard(cards, 'two', () => 0).id, 'one');
  assert.equal(pickRandomCard([{ id: 'only' }], 'only', () => 0).id, 'only');
  assert.equal(pickRandomCard([], null, () => 0), null);
});
