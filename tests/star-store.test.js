import test from 'node:test';
import assert from 'node:assert/strict';
import { finalizeEvent, generateSecretKey } from 'nostr-tools/pure';

import { CAMPAIGN_TAG, EVENT_KIND } from '../src/lib/star-events.js';
import { StarStore } from '../src/store.js';

class MemoryStorage {
  constructor(entries = {}) {
    this.values = new Map(Object.entries(entries));
  }

  getItem(key) {
    return this.values.get(key) ?? null;
  }

  setItem(key, value) {
    this.values.set(key, String(value));
  }
}

class FakePool {
  constructor({ events = [], accept = true } = {}) {
    this.events = events;
    this.accept = accept;
    this.published = [];
    this.destroyed = false;
  }

  querySync() {
    return Promise.resolve([...this.events]);
  }

  publish(relays, event) {
    this.published.push(event);
    return relays.map(() => (this.accept
      ? Promise.resolve('')
      : Promise.reject(new Error('offline test pool'))));
  }

  listConnectionStatus() {
    return new Map([['wss://relay.test', this.accept]]);
  }

  destroy() {
    this.destroyed = true;
  }
}

function signedEvent(secretKey, payload) {
  return finalizeEvent(
    {
      kind: EVENT_KIND,
      created_at: 1790000000 + Math.floor(Math.random() * 1000),
      tags: [['t', CAMPAIGN_TAG], ['client', 'domi-reran-star-tree']],
      content: JSON.stringify(payload),
    },
    secretKey,
  );
}

function makeStore(overrides = {}) {
  return new StarStore({
    primaryRelays: ['wss://relay.test'],
    extraRelays: [],
    relays: ['wss://relay.test'],
    storage: new MemoryStorage(),
    secretKey: generateSecretKey(),
    pool: new FakePool(),
    ...overrides,
  });
}

test('load merges cards and counts unique people across cards and lights', async () => {
  const one = generateSecretKey();
  const two = generateSecretKey();
  const events = [
    signedEvent(one, { v: 1, type: 'card', name: '椰蓉一号', message: '第一条祝福。', accent: 'amber' }),
    signedEvent(one, { v: 1, type: 'card', name: '椰蓉一号', message: '第二条祝福。', accent: 'peach' }),
    signedEvent(two, { v: 1, type: 'light' }),
  ];
  const store = makeStore({ pool: new FakePool({ events }) });
  await store.load();
  const snapshot = store.getSnapshot();
  assert.equal(snapshot.cards.length, 2);
  assert.equal(snapshot.litCount, 2);
  assert.equal(snapshot.sync, 'online');
  assert.equal(snapshot.outboxCount, 0);
  assert.equal(snapshot.hasLit, false);
  store.hideCard(snapshot.cards[0].id);
  assert.equal(store.getSnapshot().cards.length, 1);
  assert.equal(store.getSnapshot().litCount, 2);
  store.destroy();
});

test('adding a card publishes, caches it, and its author only counts once', async () => {
  const storage = new MemoryStorage();
  const pool = new FakePool();
  const store = makeStore({ storage, pool });
  const first = await store.addCard({ name: '晚风', message: '祝然然圣诞快乐。', accent: 'cream' });
  assert.equal(first.ok, true);
  assert.equal(first.shared, true);
  assert.equal(first.event.name, '晚风');
  assert.equal(store.getSnapshot().litCount, 1);

  const second = await store.addCard({ name: '晚风', message: '再写一张也不重复计数。', accent: 'amber' });
  assert.equal(second.shared, true);
  assert.equal(store.getSnapshot().cards.length, 2);
  assert.equal(store.getSnapshot().litCount, 1);
  assert.equal(pool.published.length, 2);

  const cached = makeStore({
    storage,
    pool: new FakePool({ accept: false }),
    secretKey: store.secretKey,
  });
  assert.equal(cached.getSnapshot().cards.length, 2);
  assert.equal(cached.getSnapshot().litCount, 1);
  store.destroy();
  cached.destroy();
});

test('invalid drafts never reach the network', async () => {
  const pool = new FakePool();
  const store = makeStore({ pool });
  const result = await store.addCard({ name: '', message: ' ', accent: 'amber' });
  assert.equal(result.ok, false);
  assert.match(result.errors.message, /至少/);
  assert.equal(pool.published.length, 0);
  assert.equal(store.getSnapshot().cards.length, 0);
  store.destroy();
});

test('a light adds one participant without adding a greeting', async () => {
  const store = makeStore();
  const result = await store.addLight();
  assert.equal(result.ok, true);
  assert.equal(result.shared, true);
  assert.equal(store.getSnapshot().litCount, 1);
  assert.equal(store.getSnapshot().hasLit, true);
  assert.equal(store.getSnapshot().cards.length, 0);
  store.destroy();
});

test('offline greetings are queued locally and flushed on the next visit', async () => {
  const storage = new MemoryStorage();
  const firstPool = new FakePool({ accept: false });
  const first = makeStore({ storage, pool: firstPool });
  await first.load();
  const result = await first.addCard({ name: '离线星', message: '先存在这里，稍后见。', accent: 'amber' });
  assert.equal(result.ok, true);
  assert.equal(result.shared, false);
  assert.equal(result.queued, true);
  assert.equal(first.getSnapshot().outboxCount, 1);
  assert.equal(first.getSnapshot().litCount, 1);
  first.destroy();

  const secondPool = new FakePool({ accept: true });
  const second = makeStore({ storage, pool: secondPool });
  await second.load();
  assert.equal(second.getSnapshot().outboxCount, 0);
  assert.equal(second.getSnapshot().cards.length, 1);
  assert.equal(second.getSnapshot().sync, 'online');
  assert.equal(secondPool.published.length, 1);
  assert.equal(secondPool.published[0].id, result.event.id);
  second.destroy();
});

