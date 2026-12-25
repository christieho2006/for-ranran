export const CAMPAIGN_TAG = 'domi-reran-star-2026';
export const EVENT_KIND = 30078;
export const EVENT_VERSION = 1;
export const CLIENT_TAG = 'domi-reran-star-tree';

export const MAX_NAME = 16;
export const MAX_MESSAGE = 180;
export const DEFAULT_NAME = '匿名的椰蓉';
export const ACCENTS = ['amber', 'peach', 'cream'];
export const ORNAMENTS = ['star', 'bell', 'snowflake', 'candy', 'bow'];
export const DEFAULT_ORNAMENT = 'star';

export function charLength(value) {
  return Array.from(value).length;
}

function stripControlCharacters(value, keepNewlines = false) {
  const withoutBidi = value.replace(/[\u202A-\u202E\u2066-\u2069\u200E\u200F]/g, '');
  if (keepNewlines) {
    return withoutBidi.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  }
  return withoutBidi.replace(/[\u0000-\u001F\u007F]/g, ' ');
}

export function normalizeName(value) {
  return stripControlCharacters(String(value ?? ''))
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeMessage(value) {
  const cleaned = stripControlCharacters(String(value ?? ''), true)
    .replace(/\t/g, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \u00A0]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return cleaned;
}

/**
 * Validate a greeting before it is signed and sent to the star relays.
 * Returns normalized values so the preview and the published event agree.
 */
export function validateDraft({
  name = '',
  message = '',
  accent = 'amber',
  ornament = DEFAULT_ORNAMENT,
} = {}) {
  const normalizedName = normalizeName(name);
  const normalizedMessage = normalizeMessage(message);
  const normalizedAccent = ACCENTS.includes(accent) ? accent : 'amber';
  const normalizedOrnament = ORNAMENTS.includes(ornament) ? ornament : DEFAULT_ORNAMENT;
  const errors = {};

  if (normalizedName && charLength(normalizedName) > MAX_NAME) {
    errors.name = `名字最多 ${MAX_NAME} 个字。`;
  }
  if (charLength(normalizedMessage) < 2) {
    errors.message = '至少写 2 个字，让星星听见你的心愿。';
  } else if (charLength(normalizedMessage) > MAX_MESSAGE) {
    errors.message = `贺卡最多 ${MAX_MESSAGE} 个字，试着把心意写得更短一点吧。`;
  }

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    value: {
      name: normalizedName || DEFAULT_NAME,
      message: normalizedMessage,
      accent: normalizedAccent,
      ornament: normalizedOrnament,
    },
  };
}

export function makeCardPayload(draft) {
  return {
    v: EVENT_VERSION,
    type: 'card',
    name: draft.name,
    message: draft.message,
    accent: draft.accent,
    ornament: ORNAMENTS.includes(draft.ornament) ? draft.ornament : DEFAULT_ORNAMENT,
  };
}

export function makeLightPayload() {
  return { v: EVENT_VERSION, type: 'light' };
}

function hasCampaignTag(tags, campaign) {
  return Array.isArray(tags) && tags.some((tag) => tag[0] === 't' && tag[1] === campaign);
}

function isHex64(value) {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}

/**
 * Parse the public event into the small, safe shape the interface renders.
 * Any malformed, oversized or unrelated event is ignored.
 */
export function parseStarEvent(event, campaign = CAMPAIGN_TAG) {
  if (!event || event.kind !== EVENT_KIND) return null;
  if (!isHex64(event.id) || !isHex64(event.pubkey)) return null;
  if (!Number.isFinite(event.created_at) || event.created_at <= 0) return null;
  if (!hasCampaignTag(event.tags, campaign)) return null;
  if (typeof event.content !== 'string' || event.content.length > 2200) return null;

  let payload;
  try {
    payload = JSON.parse(event.content);
  } catch {
    return null;
  }
  if (!payload || payload.v !== EVENT_VERSION) return null;

  const base = {
    id: event.id,
    pubkey: event.pubkey,
    createdAt: event.created_at * 1000,
    type: payload.type,
  };

  if (payload.type === 'light') return base;
  if (payload.type !== 'card') return null;

  const name = normalizeName(payload.name);
  const message = normalizeMessage(payload.message);
  const accent = ACCENTS.includes(payload.accent) ? payload.accent : 'amber';
  const ornament = ORNAMENTS.includes(payload.ornament) ? payload.ornament : DEFAULT_ORNAMENT;
  if (name && charLength(name) > MAX_NAME) return null;
  if (charLength(message) < 2 || charLength(message) > MAX_MESSAGE) return null;

  return {
    ...base,
    name: name || DEFAULT_NAME,
    message,
    accent,
    ornament,
  };
}

export function sortNewestFirst(cards) {
  return [...cards].sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id));
}

/**
 * Choose a random card, avoiding an immediate repeat whenever possible.
 */
export function pickRandomCard(cards, lastId = null, random = Math.random) {
  if (!Array.isArray(cards) || cards.length === 0) return null;
  const pool = cards.length > 1 && lastId ? cards.filter((card) => card.id !== lastId) : cards;
  const candidates = pool.length > 0 ? pool : cards;
  const index = Math.min(candidates.length - 1, Math.floor(random() * candidates.length));
  return candidates[index];
}
