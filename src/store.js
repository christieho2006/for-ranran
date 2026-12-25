import { SimplePool } from 'nostr-tools/pool';
import {
  finalizeEvent,
  generateSecretKey,
  getPublicKey,
} from 'nostr-tools/pure';

import {
  CAMPAIGN_TAG,
  CLIENT_TAG,
  EVENT_KIND,
  EVENT_VERSION,
  makeCardPayload,
  makeLightPayload,
  parseStarEvent,
  sortNewestFirst,
  validateDraft,
} from './lib/star-events.js';

export const PRIMARY_RELAYS = [
  'wss://relay.nostr.net',
  'wss://relay-rpi.edufeed.org',
];

export const EXTRA_RELAYS = [
  'wss://nos.lol',
  'wss://relay.damus.io',
  'wss://relay.primal.net',
  'wss://relay.nostr.band',
];

export const RELAYS = [...PRIMARY_RELAYS, ...EXTRA_RELAYS];

const STORAGE_PREFIX = 'domi-reran-star:v1';
const SECRET_KEY = `${STORAGE_PREFIX}:identity`;
const CACHE_KEY = `${STORAGE_PREFIX}:cache`;
const OUTBOX_KEY = `${STORAGE_PREFIX}:outbox`;
const HIDDEN_KEY = `${STORAGE_PREFIX}:hidden`;
const MAX_EVENTS = 800;
const QUERY_LIMIT = 500;
const PUBLISH_WAIT_MS = 5200;

function bytesToHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(hex)) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function randomId() {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

function getStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readJson(storage, key, fallback) {
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(storage, key, value) {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or a full quota should never stop a greeting from being shown.
  }
}

function loadIdentity(storage) {
  const saved = storage?.getItem(SECRET_KEY);
  const savedBytes = hexToBytes(saved ?? '');
  if (savedBytes?.length === 32) return savedBytes;

  const secret = generateSecretKey();
  try {
    storage?.setItem(SECRET_KEY, bytesToHex(secret));
  } catch {
    // An in-memory identity still lets this visit write to the public relays.
  }
  return secret;
}

function defaultPool() {
  return new SimplePool({ enablePing: true, enableReconnect: false, maxWaitForConnection: 4200 });
}

/**
 * A small, serverless data layer.
 *
 * Every visitor receives a random local key. Greetings and "I lit a star" notes
 * are signed public Nostr events; open relays make them available to everyone.
 * There is no login, no database password in the bundle, and no central server.
 */
export class StarStore {
  constructor({
    campaign = CAMPAIGN_TAG,
    relays = RELAYS,
    primaryRelays = PRIMARY_RELAYS,
    extraRelays = EXTRA_RELAYS,
    storage = getStorage(),
    pool = defaultPool(),
    secretKey = loadIdentity(storage),
  } = {}) {
    this.campaign = campaign;
    this.relays = relays;
    this.primaryRelays = primaryRelays;
    this.extraRelays = extraRelays;
    this.storage = storage;
    this.pool = pool;
    this.secretKey = secretKey;
    this.pubkey = getPublicKey(secretKey);

    this.events = new Map();
    this.outbox = this.#readOutbox();
    this.hiddenIds = new Set(readJson(storage, HIDDEN_KEY, []));
    this.listeners = new Set();
    this.sync = 'idle';
    this.loadPromise = null;
    this.lastRefreshAt = 0;

    const cached = readJson(storage, CACHE_KEY, []);
    if (Array.isArray(cached)) this.#hydrateCache(cached);
    this.#mergeEvents(this.outbox, false);
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  #notify() {
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch (error) {
        console.error('StarStore listener failed', error);
      }
    }
  }

  #readOutbox() {
    const saved = readJson(this.storage, OUTBOX_KEY, []);
    return Array.isArray(saved) ? saved.filter((event) => event?.id && event?.sig) : [];
  }

  #persistOutbox() {
    writeJson(this.storage, OUTBOX_KEY, this.outbox);
  }

  #putInOutbox(event) {
    if (!this.outbox.some((queued) => queued.id === event.id)) {
      this.outbox.push(event);
      this.#persistOutbox();
    }
  }

  #removeFromOutbox(eventId) {
    const before = this.outbox.length;
    this.outbox = this.outbox.filter((queued) => queued.id !== eventId);
    if (this.outbox.length !== before) this.#persistOutbox();
  }

  #mergeEvents(rawEvents, notify = true) {
    let changed = false;
    for (const raw of rawEvents) {
      const parsed = parseStarEvent(raw, this.campaign);
      if (parsed && !this.events.has(parsed.id)) {
        this.events.set(parsed.id, parsed);
        changed = true;
      }
    }

    if (this.events.size > MAX_EVENTS) {
      const oldestFirst = [...this.events.values()].sort((a, b) => a.createdAt - b.createdAt);
      const removeCount = this.events.size - MAX_EVENTS;
      for (let index = 0; index < removeCount; index += 1) {
        const candidate = oldestFirst[index];
        if (candidate.pubkey !== this.pubkey) this.events.delete(candidate.id);
      }
    }

    if (changed) {
      const serializable = [...this.events.values()];
      writeJson(this.storage, CACHE_KEY, serializable);
    }
    if (changed && notify) this.#notify();
    return changed;
  }

  #hydrateCache(cached) {
    for (const item of cached) {
      if (
        !item
        || typeof item.id !== 'string'
        || typeof item.pubkey !== 'string'
        || !Number.isFinite(item.createdAt)
        || !['card', 'light'].includes(item.type)
      ) continue;

      if (item.type === 'light') {
        this.events.set(item.id, {
          id: item.id,
          pubkey: item.pubkey,
          createdAt: item.createdAt,
          type: 'light',
        });
        continue;
      }

      const validation = validateDraft({
        name: item.name,
        message: item.message,
        accent: item.accent,
        ornament: item.ornament,
      });
      if (!validation.ok) continue;
      this.events.set(item.id, {
        id: item.id,
        pubkey: item.pubkey,
        createdAt: item.createdAt,
        type: 'card',
        ...validation.value,
      });
    }
  }

  #snapshotFromEvents() {
    const all = [...this.events.values()];
    const allCards = sortNewestFirst(all.filter((event) => event.type === 'card'));
    const cards = allCards.filter((card) => !this.hiddenIds.has(card.id));
    const lightPubkeys = new Set(all.map((event) => event.pubkey));
    return {
      cards,
      allCardCount: allCards.length,
      litCount: lightPubkeys.size,
      sync: this.sync,
      pubkey: this.pubkey,
      hasLit: lightPubkeys.has(this.pubkey),
      outboxCount: this.outbox.length,
    };
  }

  getSnapshot() {
    return this.#snapshotFromEvents();
  }

  async load() {
    if (this.loadPromise) return this.loadPromise;
    this.loadPromise = this.#load();
    return this.loadPromise;
  }

  async #load() {
    this.sync = 'loading';
    this.#notify();

    const query = (relayGroup, maxWait) => this.pool.querySync(
      relayGroup,
      {
        kinds: [EVENT_KIND],
        '#t': [this.campaign],
        limit: QUERY_LIMIT,
      },
      { maxWait },
    );

    const markConnectedIfPossible = () => {
      try {
        const connected = [...this.pool.listConnectionStatus().values()].some(Boolean);
        if (connected) {
          this.sync = 'online';
          this.#notify();
        }
        return connected;
      } catch {
        return false;
      }
    };

    const readGroup = async (relayGroup, maxWait) => {
      try {
        const events = await query(relayGroup, maxWait);
        this.#mergeEvents(events);
        markConnectedIfPossible();
      } catch (error) {
        console.warn('Star relay query failed', error);
      }
    };

    await Promise.all([
      readGroup(this.primaryRelays, 2800),
      readGroup(this.extraRelays, 5000),
    ]);

    const connected = markConnectedIfPossible();
    this.sync = connected ? 'online' : 'offline';
    this.lastRefreshAt = Date.now();
    this.#notify();

    await this.flushOutbox();
    return this.getSnapshot();
  }

  async refresh({ maxWait = 3000 } = {}) {
    const now = Date.now();
    if (now - this.lastRefreshAt < 8000) return this.getSnapshot();
    this.lastRefreshAt = now;

    const groups = [this.primaryRelays, this.extraRelays];
    await Promise.all(groups.map(async (group) => {
      try {
        const events = await this.pool.querySync(
          group,
          { kinds: [EVENT_KIND], '#t': [this.campaign], limit: QUERY_LIMIT },
          { maxWait },
        );
        this.#mergeEvents(events);
      } catch (error) {
        console.warn('Star relay refresh failed', error);
      }
    }));

    try {
      const connected = [...this.pool.listConnectionStatus().values()].some(Boolean);
      if (connected) this.sync = 'online';
    } catch {
      // Keep the previous sync state if the pool cannot be inspected.
    }
    this.#notify();
    return this.getSnapshot();
  }

  /**
   * Resolve once the first relay accepts the event, or false when every relay
   * fails / none answers before the deadline. All promises have catch handlers,
   * so losing relays cannot cause unhandled rejections after an early success.
   */
  publishFirst(event, timeoutMs = PUBLISH_WAIT_MS) {
    return new Promise((resolve) => {
      let finish;
      let done = false;
      let failures = 0;
      const complete = (value) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(value);
      };
      const timer = setTimeout(() => complete(false), timeoutMs);

      let attempts;
      try {
        attempts = this.pool.publish(this.relays, event, { maxWait: timeoutMs });
      } catch {
        complete(false);
        return;
      }

      attempts.forEach((attempt) => {
        attempt.then(
          () => complete(true),
          () => {
            failures += 1;
            if (failures >= attempts.length) complete(false);
          },
        );
      });
    });
  }

  async flushOutbox() {
    if (this.outbox.length === 0) return 0;
    const queued = [...this.outbox];
    const outcomes = await Promise.all(queued.map((event) => this.publishFirst(event, 3800)));
    let delivered = 0;
    outcomes.forEach((accepted, index) => {
      if (accepted) {
        this.#removeFromOutbox(queued[index].id);
        delivered += 1;
      }
    });
    if (delivered > 0) {
      this.sync = 'online';
      this.#notify();
    }
    return delivered;
  }

  #createEvent(payload) {
    const createdAt = Math.floor(Date.now() / 1000);
    return finalizeEvent(
      {
        kind: EVENT_KIND,
        created_at: createdAt,
        tags: [
          ['d', randomId()],
          ['t', this.campaign],
          ['client', CLIENT_TAG],
          ['schema', `domi-reran-star/${EVENT_VERSION}`],
        ],
        content: JSON.stringify(payload),
      },
      this.secretKey,
    );
  }

  async #deliver(event) {
    // Keep a local copy before the network call. If the tab closes mid-send, the
    // outbox will try again on the next visit.
    this.#putInOutbox(event);
    this.#mergeEvents([event]);
    this.#notify();

    const accepted = await this.publishFirst(event);
    if (accepted) {
      this.#removeFromOutbox(event.id);
      this.sync = 'online';
    } else {
      this.sync = 'offline';
    }
    this.#notify();

    return {
      ok: true,
      shared: accepted,
      queued: !accepted,
      event: parseStarEvent(event, this.campaign),
      snapshot: this.getSnapshot(),
    };
  }

  async addCard(draft) {
    const validation = validateDraft(draft);
    if (!validation.ok) {
      return { ok: false, errors: validation.errors };
    }
    const event = this.#createEvent(makeCardPayload(validation.value));
    return this.#deliver(event);
  }

  async addLight() {
    const event = this.#createEvent(makeLightPayload());
    return this.#deliver(event);
  }

  hideCard(cardId) {
    if (!this.events.has(cardId)) return;
    this.hiddenIds.add(cardId);
    writeJson(this.storage, HIDDEN_KEY, [...this.hiddenIds]);
    this.#notify();
  }

  unhideAll() {
    if (this.hiddenIds.size === 0) return;
    this.hiddenIds.clear();
    writeJson(this.storage, HIDDEN_KEY, []);
    this.#notify();
  }

  destroy() {
    try {
      this.pool.destroy();
    } catch {
      // Nothing else to clean up.
    }
    this.listeners.clear();
  }
}
