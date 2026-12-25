import '@fontsource/cormorant-garamond/latin-500.css';
import '@fontsource/cormorant-garamond/latin-500-italic.css';
import '@fontsource/cormorant-garamond/latin-600.css';
import './style.css';

import { StarAudio } from './audio.js';
import { StarFx } from './fx.js';
import {
  CAMPAIGN_TAG,
  DEFAULT_NAME,
  MAX_MESSAGE,
  MAX_NAME,
  charLength,
  normalizeMessage,
  normalizeName,
  pickRandomCard,
  validateDraft,
} from './lib/star-events.js';
import { renderWishPoster } from './lib/wish-poster.js';
import {
  constellationLinePoints,
  getConstellation,
  pickConstellationBlessing,
} from './lib/constellations.js';
import { timeMoodForDate, timeMoodLabel } from './lib/time-mood.js';
import { StarScene } from './scene.js';
import { EXTRA_RELAYS, PRIMARY_RELAYS, StarStore } from './store.js';

const byId = (id) => document.getElementById(id);
const reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
let reducedMotion = reduceMotionQuery.matches;
let currentTimeMood = timeMoodForDate();
const isLocalHost = ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname);

const campaign = (() => {
  const param = new URLSearchParams(window.location.search).get('campaign');
  const isLocal = ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname);
  return isLocal && param?.startsWith('domi-reran-star-e2e-') ? param : CAMPAIGN_TAG;
})();
const PUBLIC_SITE_URL = isLocalHost
  ? 'https://christieho2006.github.io/for-ranran/'
  : `${window.location.origin}${window.location.pathname}`;

const elements = {
  sceneCanvas: byId('scene'),
  fxCanvas: byId('fx'),
  hero: byId('hero'),
  wishCopy: byId('wishCopy'),
  lightCount: byId('lightCount'),
  syncNote: byId('syncNote'),
  syncText: byId('syncText'),
  dustCount: byId('dustCount'),
  writeBtn: byId('writeBtn'),
  drawBtn: byId('drawBtn'),
  soundToggle: byId('soundToggle'),
  trackBtn: byId('trackBtn'),
  trackName: byId('trackName'),
  shareBtn: byId('shareBtn'),
  skipIntroBtn: byId('skipIntroBtn'),
  composeDialog: byId('composeDialog'),
  composeForm: byId('composeForm'),
  nameInput: byId('nameInput'),
  messageInput: byId('messageInput'),
  nameError: byId('nameError'),
  messageError: byId('messageError'),
  charCount: byId('charCount'),
  formError: byId('formError'),
  submitBtn: byId('submitBtn'),
  submitLabel: document.querySelector('#submitBtn .btn__label'),
  lightOnlyBtn: byId('lightOnlyBtn'),
  previewCard: byId('previewCard'),
  previewMessage: byId('previewMessage'),
  previewName: byId('previewName'),
  previewDate: byId('previewDate'),
  cardDialog: byId('cardDialog'),
  cardEmpty: byId('cardEmpty'),
  cardFilled: byId('cardFilled'),
  cardTotal: byId('cardTotal'),
  myBadge: byId('myBadge'),
  viewCard: byId('viewCard'),
  viewMessage: byId('viewMessage'),
  viewName: byId('viewName'),
  viewDate: byId('viewDate'),
  nextCardBtn: byId('nextCardBtn'),
  fireworkBtn: byId('fireworkBtn'),
  writeFromCardBtn: byId('writeFromCardBtn'),
  posterBtn: byId('posterBtn'),
  hideCardBtn: byId('hideCardBtn'),
  emptyWriteBtn: byId('emptyWriteBtn'),
  ornamentNote: byId('ornamentNote'),
  previewOrnament: byId('previewOrnament'),
  posterDialog: byId('posterDialog'),
  posterImage: byId('posterImage'),
  downloadPosterBtn: byId('downloadPosterBtn'),
  posterStatus: byId('posterStatus'),
  timeMood: byId('timeMood'),
  shakeTreeBtn: byId('shakeTreeBtn'),
  constellationBtn: byId('constellationBtn'),
  doodleBtn: byId('doodleBtn'),
  constellationDialog: byId('constellationDialog'),
  constellationBoard: byId('constellationBoard'),
  constellationLine: byId('constellationLine'),
  constellationNodes: byId('constellationNodes'),
  constellationReward: byId('constellationReward'),
  constellationBlessing: byId('constellationBlessing'),
  constellationHint: byId('constellationHint'),
  constellationAgainBtn: byId('constellationAgainBtn'),
  gameTabs: [...document.querySelectorAll('.game-tab')],
  toast: byId('toast'),
};

const PLACEHOLDER_MESSAGE = '写下第一句话，\n它会在这里发光…';
const ORNAMENT_LABELS = {
  star: '星芒',
  bell: '铃铛',
  snowflake: '雪花',
  candy: '糖果',
  bow: '蝴蝶结',
};

let currentCard = null;
let lastShownCardId = null;
let lastCountTarget = 0;
let displayedCount = 0;
let countAnimationFrame = 0;
let toastTimer = 0;
let submitting = false;
let messageRevealToken = 0;
let messageRevealTimer = 0;
let composeTrigger = null;
let scene = null;
let fx = null;
let introAnnounced = false;
let drawingInFlight = false;
let posterUrl = '';
let posterBlob = null;
let posterGenerating = false;
let posterFilename = 'ranran-star-wish.png';
let secretBuffer = '';
let lastSecretAt = -Infinity;
let doodleActive = false;
let shakeCooldownUntil = 0;
let lastDeviceShakeAt = 0;
let deviceMotionBound = false;
let constellationShapeId = 'heart';
let constellationProgress = 0;
let constellationComplete = false;
let constellationBlessing = '';

function formatDate(timestamp) {
  const formatter = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date(timestamp)).replace(/\//g, '.');
}

elements.previewDate.textContent = formatDate(Date.now());
document.body.dataset.timeMood = currentTimeMood;
elements.timeMood.textContent = timeMoodLabel(currentTimeMood);

// ---------------------------------------------------------------------------
// Toast: dialogs live in the browser's top layer, so the toast joins whichever
// modal is currently open (if any) rather than hiding behind its backdrop.
// ---------------------------------------------------------------------------
function currentModalDialog() {
  return [...document.querySelectorAll('dialog[open]')].at(-1) ?? null;
}

function showToast(message, { duration = 3600 } = {}) {
  window.clearTimeout(toastTimer);
  const host = currentModalDialog() ?? document.body;
  if (elements.toast.parentElement !== host) host.append(elements.toast);
  elements.toast.textContent = message;
  elements.toast.classList.remove('is-visible');
  // Reading offsetWidth restarts the entrance transition on a second toast.
  void elements.toast.offsetWidth;
  elements.toast.classList.add('is-visible');
  toastTimer = window.setTimeout(() => {
    elements.toast.classList.remove('is-visible');
  }, duration);
}

function hideToast() {
  window.clearTimeout(toastTimer);
  elements.toast.classList.remove('is-visible');
}

// ---------------------------------------------------------------------------
// Scene and effect layers
// ---------------------------------------------------------------------------
try {
  scene = new StarScene(elements.sceneCanvas, {
    reducedMotion,
    timeMood: currentTimeMood,
    onFirstFrame: () => document.body.classList.add('is-ready'),
    onBurst: (x, y) => fx?.burst(x, y, { count: 30, power: 1.05 }),
    onIntroComplete: () => {
      if (introAnnounced) return;
      introAnnounced = true;
      document.body.classList.remove('is-intro');
      document.body.classList.add('intro-complete');
      if (reducedMotion) return;
      const starPosition = scene?.getTopStarScreenPosition() ?? {
        x: window.innerWidth * 0.665,
        y: window.innerHeight * 0.14,
      };
      fx?.celebrate(starPosition.x, starPosition.y);
    },
    onLanternClick: (card) => {
      if (card) openCardById(card.id);
    },
    onStarTripleTap: () => {
      const starPosition = scene?.getTopStarScreenPosition() ?? {
        x: window.innerWidth * 0.665,
        y: window.innerHeight * 0.14,
      };
      if (!reducedMotion) {
        fx?.heartBurst(
          starPosition.x,
          starPosition.y + Math.min(64, window.innerHeight * 0.06),
        );
      }
      audio.chime('heart');
      showToast(
        reducedMotion
          ? '树梢的小秘密：你找到了心的彩蛋 ✦'
          : '树梢的小秘密：一场心形星雨落下来了 ✦',
        { duration: 4500 },
      );
    },
    onDoodleStart: (x, y) => fx?.doodleSegment(x, y, x, y),
    onDoodleSegment: (x1, y1, x2, y2) => fx?.doodleSegment(x1, y1, x2, y2),
  });
  document.body.classList.add('has-webgl');
  if (!reducedMotion && !scene.introDone) document.body.classList.add('is-intro');
  else document.body.classList.add('intro-complete');
  elements.dustCount.textContent = new Intl.NumberFormat('zh-CN').format(scene.particleCount);
  fx = new StarFx(elements.fxCanvas, { reducedMotion });
  fx.start();
} catch (error) {
  console.warn('WebGL scene could not start', error);
  document.body.classList.add('no-webgl', 'is-ready', 'intro-complete');
  elements.dustCount.textContent = '—';
  // The 2D shooting-star layer is optional; the page still works without WebGL.
  try {
    fx = new StarFx(elements.fxCanvas, { reducedMotion });
    fx.start();
  } catch {
    fx = null;
  }
}

elements.skipIntroBtn?.addEventListener('click', () => {
  if (!scene || scene.introDone) return;
  scene.skipIntro();
});

function celebrate() {
  scene?.celebrate();
  if (fx) {
    const starPosition = scene?.getTopStarScreenPosition() ?? {
      x: window.innerWidth * 0.67,
      y: window.innerHeight * 0.2,
    };
    fx.celebrate(starPosition.x, starPosition.y);
  }
}

function updateMobileSafeArea() {
  if (!scene) return;
  const compactLandscape = window.innerWidth <= 900
    && window.innerHeight < 540
    && window.innerWidth > window.innerHeight;
  if (compactLandscape) {
    scene.setMobileSafeArea(null);
    scene.setCompactLandscapeArea({
      top: Math.max(66, window.innerHeight * 0.21),
      bottom: window.innerHeight - 14,
      xFraction: 0.7,
    });
    return;
  }
  scene.setCompactLandscapeArea(null);
  if (window.innerWidth > 900) {
    scene.setMobileSafeArea(null);
    return;
  }
  const copyRect = document.querySelector('.hero__copy').getBoundingClientRect();
  const actionsRect = document.querySelector('.actions').getBoundingClientRect();
  const topGap = window.innerHeight < 640 ? 30 : 68;
  scene.setMobileSafeArea({
    // Leave room for the star sprite's halo above its projected centre.
    top: copyRect.bottom + topGap,
    bottom: actionsRect.top - 12,
  });
}

updateMobileSafeArea();
document.fonts?.ready.then(() => updateMobileSafeArea());
window.addEventListener('resize', () => {
  window.requestAnimationFrame(updateMobileSafeArea);
});

// ---------------------------------------------------------------------------
// Sound
// ---------------------------------------------------------------------------
const audio = new StarAudio({
  onChange: (enabled) => {
    elements.soundToggle.setAttribute('aria-pressed', String(enabled));
    elements.soundToggle.setAttribute(
      'aria-label',
      enabled ? '有声，点击关闭银河声音' : '打开银河声音',
    );
    elements.soundToggle.classList.toggle('is-on', enabled);
    elements.soundToggle.querySelector('.tool__text').textContent = enabled ? '有声' : '声音';
    document.body.classList.toggle('sound-on', enabled);
    if (enabled) {
      elements.trackName.textContent = audio.trackName;
      elements.trackBtn.setAttribute(
        'aria-label',
        `切换音乐盒曲目，当前：${audio.trackName}`,
      );
    }
  },
});

elements.soundToggle.addEventListener('click', async () => {
  const enabled = await audio.toggle();
  if (enabled) showToast('银河有声了。点右上角的 ♪ 可以切换音乐盒曲目。');
});

elements.trackBtn.addEventListener('click', () => {
  if (!audio.enabled) {
    showToast('先打开声音，再切换音乐盒曲目。');
    return;
  }
  const name = audio.nextTrack();
  elements.trackName.textContent = name;
  elements.trackBtn.setAttribute('aria-label', `切换音乐盒曲目，当前：${name}`);
  audio.chime('card');
  showToast(`音乐盒 · ${name}`, { duration: 2200 });
});

// ---------------------------------------------------------------------------
// Shared, serverless card store
// ---------------------------------------------------------------------------
const store = new StarStore({
  campaign,
  primaryRelays: PRIMARY_RELAYS,
  extraRelays: EXTRA_RELAYS,
});

function renderCount(value) {
  const target = Math.max(0, Number(value) || 0);
  lastCountTarget = target;
  cancelAnimationFrame(countAnimationFrame);

  if (reducedMotion || Math.abs(target - displayedCount) > 28) {
    displayedCount = target;
    elements.lightCount.textContent = String(target);
    return;
  }

  const from = displayedCount;
  const start = performance.now();
  const duration = 720;
  const step = (now) => {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    displayedCount = Math.round(from + (target - from) * eased);
    elements.lightCount.textContent = String(displayedCount);
    if (progress < 1) countAnimationFrame = requestAnimationFrame(step);
    else displayedCount = target;
  };
  countAnimationFrame = requestAnimationFrame(step);
}

function syncTextFor(state) {
  if (state.sync === 'loading' || state.sync === 'idle') return '正在连接星河…';
  if (state.outboxCount > 0 && state.sync === 'online') {
    return `有 ${state.outboxCount} 张贺卡正在等待送达…`;
  }
  if (state.sync === 'offline') {
    return state.outboxCount > 0
      ? '星河暂时没有回应，你的心意已先收好，稍后会自动送出。'
      : '星河暂时没有回应，仍可点亮并写下贺卡，稍后会自动送出。';
  }
  if (state.cards.length === 0) return '星河正在等第一张贺卡。';
  return `星河里已有 ${state.cards.length} 张贺卡 · 点击树上的小星也能读信。`;
}

function renderState(state) {
  renderCount(state.litCount);
  elements.wishCopy.setAttribute(
    'aria-label',
    `已有 ${state.litCount} 个椰蓉为domi点亮星星，你愿意一起为然然点亮这片星空吗？`,
  );
  elements.syncText.textContent = syncTextFor(state);
  elements.syncNote.dataset.state = state.sync;
  document.body.classList.toggle('has-lit', state.hasLit);
  elements.lightCount.setAttribute('aria-label', `${state.litCount} 个`);
  scene?.setCardLanterns(state.cards);
  if (window.innerWidth <= 900) window.requestAnimationFrame(updateMobileSafeArea);
}

function readDraft() {
  return {
    name: elements.nameInput.value,
    message: elements.messageInput.value,
    accent: elements.composeForm.querySelector('input[name="accent"]:checked')?.value ?? 'amber',
    ornament: elements.composeForm.querySelector('input[name="ornament"]:checked')?.value ?? 'star',
  };
}

function cardLengthClass(message) {
  const length = charLength(normalizeMessage(message));
  if (length > 132) return 'wish-card--very-long';
  if (length > 78) return 'wish-card--long';
  return '';
}

function refreshPreview() {
  const draft = readDraft();
  const count = charLength(elements.messageInput.value);
  elements.charCount.textContent = String(count);
  elements.charCount.parentElement.classList.toggle('is-over', count > MAX_MESSAGE);

  elements.previewName.textContent = normalizeName(draft.name) || DEFAULT_NAME;
  const message = normalizeMessage(draft.message);
  elements.previewMessage.textContent = message || PLACEHOLDER_MESSAGE;
  elements.previewMessage.classList.toggle('is-placeholder', message.length === 0);
  elements.previewOrnament.textContent = `树上会挂起 · ${ORNAMENT_LABELS[draft.ornament] ?? '星芒'}`;
  elements.previewCard.className = [
    'wish-card',
    `wish-card--${draft.accent}`,
    cardLengthClass(message),
    message ? 'has-message' : 'is-empty',
  ].filter(Boolean).join(' ');
}

function clearErrors() {
  elements.nameError.textContent = '';
  elements.messageError.textContent = '';
  elements.formError.hidden = true;
  elements.nameInput.closest('.field').classList.remove('has-error');
  elements.messageInput.closest('.field').classList.remove('has-error');
}

function showErrors(errors) {
  elements.nameError.textContent = errors.name ?? '';
  elements.messageError.textContent = errors.message ?? '';
  elements.nameInput.closest('.field').classList.toggle('has-error', Boolean(errors.name));
  elements.messageInput.closest('.field').classList.toggle('has-error', Boolean(errors.message));
  elements.formError.hidden = true;
}

function resetComposeForm() {
  elements.composeForm.reset();
  clearErrors();
  refreshPreview();
}

function setSubmitting(active, mode = 'card') {
  submitting = active;
  elements.submitBtn.disabled = active;
  elements.lightOnlyBtn.disabled = active;
  elements.composeForm.classList.toggle('is-submitting', active);
  elements.submitBtn.classList.toggle('is-loading', active);
  elements.submitBtn.setAttribute('aria-busy', String(active));
  if (active) {
    elements.submitLabel.textContent = mode === 'light' ? '正在点亮星星…' : '正在送进星河…';
  } else {
    elements.submitLabel.textContent = '把贺卡送进星河';
  }
}

// ---------------------------------------------------------------------------
// Dialog orchestration
// ---------------------------------------------------------------------------
function openDialog(dialog, { stack = false } = {}) {
  if (doodleActive) setDoodleActive(false, { silent: true });
  if (!stack) {
    for (const other of document.querySelectorAll('dialog[open]')) {
      if (other !== dialog) other.close();
    }
  }
  if (!dialog.open) dialog.showModal();
  document.documentElement.classList.add('modal-open');
}

function closeDialog(dialog) {
  if (dialog.open) dialog.close();
}

function afterDialogsClosed() {
  const activeDialog = currentModalDialog();
  if (!activeDialog) {
    document.documentElement.classList.remove('modal-open');
    hideToast();
    return;
  }
  if (
    elements.toast.classList.contains('is-visible')
    && elements.toast.parentElement !== activeDialog
  ) {
    activeDialog.append(elements.toast);
  }
}

for (const dialog of [
  elements.composeDialog,
  elements.cardDialog,
  elements.posterDialog,
  elements.constellationDialog,
]) {
  dialog.addEventListener('close', afterDialogsClosed);
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) closeDialog(dialog);
  });
  dialog.addEventListener('cancel', () => {
    messageRevealToken += 1;
  });
}

document.querySelectorAll('[data-close]').forEach((button) => {
  button.addEventListener('click', () => {
    const dialog = button.closest('dialog');
    if (dialog === elements.cardDialog) {
      messageRevealToken += 1;
      window.clearTimeout(messageRevealTimer);
    }
    closeDialog(dialog);
  });
});

function openCompose() {
  clearErrors();
  refreshPreview();
  openDialog(elements.composeDialog);
  audio.chime('open');
  window.setTimeout(() => {
    if (elements.composeDialog.open) {
      elements.messageInput.focus({ preventScroll: true });
    }
  }, 80);
}

function stopMessageReveal() {
  messageRevealToken += 1;
  window.clearTimeout(messageRevealTimer);
}

function revealCardMessage(message) {
  stopMessageReveal();
  const token = messageRevealToken;
  elements.viewMessage.setAttribute('aria-label', message);
  if (reducedMotion) {
    elements.viewMessage.textContent = message;
    return;
  }

  const characters = Array.from(message);
  const tickCount = Math.min(56, characters.length);
  const charactersPerTick = Math.max(1, Math.ceil(characters.length / tickCount));
  let cursor = 0;
  elements.viewMessage.textContent = '';

  const tick = () => {
    if (token !== messageRevealToken) return;
    cursor = Math.min(characters.length, cursor + charactersPerTick);
    elements.viewMessage.textContent = characters.slice(0, cursor).join('');
    if (cursor < characters.length) {
      messageRevealTimer = window.setTimeout(tick, 18);
    }
  };
  tick();
}

function setCardDialogFilled(card, { animate = true, flip = false } = {}) {
  elements.cardEmpty.hidden = true;
  elements.cardFilled.hidden = false;
  currentCard = card;
  const isOwn = card.pubkey === store.getSnapshot().pubkey;
  elements.myBadge.hidden = !isOwn;
  elements.myBadge.textContent = isOwn ? '你写的' : '';
  elements.cardTotal.textContent = String(store.getSnapshot().cards.length);
  elements.ornamentNote.textContent = `挂件 · ${ORNAMENT_LABELS[card.ornament] ?? '星芒'}`;

  elements.viewCard.className = [
    'wish-card',
    `wish-card--${card.accent}`,
    'wish-card--viewer',
    cardLengthClass(card.message),
  ].filter(Boolean).join(' ');
  elements.viewName.textContent = card.name;
  elements.viewDate.textContent = formatDate(card.createdAt);
  elements.viewDate.dateTime = new Date(card.createdAt).toISOString();
  revealCardMessage(card.message);

  if (animate && !reducedMotion) {
    for (const animation of elements.viewCard.getAnimations?.() ?? []) animation.cancel();
    if (flip) {
      elements.viewCard.animate(
        [
          { transform: 'perspective(900px) rotateY(-72deg) scale(.96)', opacity: 0.2 },
          { transform: 'perspective(900px) rotateY(0deg) scale(1)', opacity: 1 },
        ],
        { duration: 460, easing: 'cubic-bezier(.2,.76,.25,1)' },
      );
    } else {
      elements.viewCard.classList.remove('is-entering');
      void elements.viewCard.offsetWidth;
      elements.viewCard.classList.add('is-entering');
    }
  }
}

function openRandomCard({ excludeId = currentCard?.id ?? null, flip = false } = {}) {
  const snapshot = store.getSnapshot();
  if (snapshot.cards.length === 0) {
    openEmptyCard();
    return;
  }
  const card = pickRandomCard(snapshot.cards, excludeId);
  lastShownCardId = card.id;
  setCardDialogFilled(card, { flip });
  openDialog(elements.cardDialog);
  audio.chime('card');
}

function openCardById(cardId) {
  const card = store.getSnapshot().cards.find((candidate) => candidate.id === cardId);
  if (!card) return;
  lastShownCardId = card.id;
  setCardDialogFilled(card, { animate: true });
  openDialog(elements.cardDialog);
  audio.chime('card');
}

function openEmptyCard() {
  currentCard = null;
  elements.cardEmpty.hidden = false;
  elements.cardFilled.hidden = true;
  elements.viewMessage.textContent = '';
  openDialog(elements.cardDialog);
  audio.chime('open');
}

function openSpecificCard(card, { toastMessage = '', animate = true } = {}) {
  lastShownCardId = card.id;
  setCardDialogFilled(card, { animate });
  openDialog(elements.cardDialog);
  if (toastMessage) showToast(toastMessage, { duration: 4500 });
}

// ---------------------------------------------------------------------------
// Compose flow
// ---------------------------------------------------------------------------
elements.writeBtn.addEventListener('click', () => {
  composeTrigger = elements.writeBtn;
  openCompose();
});

elements.nameInput.addEventListener('input', () => {
  elements.nameError.textContent = '';
  elements.formError.hidden = true;
  elements.nameInput.closest('.field').classList.remove('has-error');
  refreshPreview();
});

elements.messageInput.addEventListener('input', () => {
  elements.messageError.textContent = '';
  elements.formError.hidden = true;
  elements.messageInput.closest('.field').classList.remove('has-error');
  refreshPreview();
});

elements.composeForm.querySelectorAll('input[name="accent"]').forEach((radio) => {
  radio.addEventListener('change', refreshPreview);
});

elements.composeForm.querySelectorAll('input[name="ornament"]').forEach((radio) => {
  radio.addEventListener('change', refreshPreview);
});

elements.composeForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (submitting) return;

  const validation = validateDraft(readDraft());
  showErrors(validation.errors);
  if (!validation.ok) {
    if (validation.errors.name) elements.nameInput.focus({ preventScroll: true });
    else elements.messageInput.focus({ preventScroll: true });
    return;
  }

  setSubmitting(true, 'card');
  try {
    const result = await store.addCard(validation.value);
    if (!result.ok) {
      showErrors(result.errors ?? {});
      setSubmitting(false);
      return;
    }
    const submittedCard = result.event;
    resetComposeForm();
    setSubmitting(false);
    closeDialog(elements.composeDialog);
    audio.chime('lit', result.snapshot.litCount);
    celebrate();
    openSpecificCard(submittedCard, {
      toastMessage: result.shared
        ? '你的光，已经抵达星河。'
        : '网络有点远，贺卡已先收好，稍后会自动再送一次。',
    });
  } catch (error) {
    console.error('Could not deliver greeting', error);
    setSubmitting(false);
    elements.formError.textContent = '星星眨了眨眼，没能收到这张贺卡。请稍后再试一次。';
    elements.formError.hidden = false;
  }
});

elements.lightOnlyBtn.addEventListener('click', async () => {
  if (submitting) return;
  setSubmitting(true, 'light');
  try {
    const result = await store.addLight();
    closeDialog(elements.composeDialog);
    audio.chime('lit', result.snapshot.litCount);
    celebrate();
    showToast(
      result.shared
        ? '你点亮了一颗星，它已经汇入星河。'
        : '一颗星已先在你这里亮起，稍后会自动送达。',
      { duration: 4200 },
    );
  } catch (error) {
    console.error('Could not light star', error);
    setSubmitting(false);
    elements.formError.textContent = '这一下没点亮，再试一次吧。';
    elements.formError.hidden = false;
  } finally {
    setSubmitting(false);
  }
});

// ---------------------------------------------------------------------------
// Random card flow
// ---------------------------------------------------------------------------
async function drawCardWithMeteor() {
  if (drawingInFlight) return;
  const snapshot = store.getSnapshot();
  if (snapshot.cards.length === 0) {
    openRandomCard({ excludeId: lastShownCardId });
    return;
  }
  if (scene && !scene.introDone) {
    scene.skipIntro();
    await new Promise((resolve) => window.setTimeout(resolve, 180));
  }
  if (!fx || reducedMotion) {
    openRandomCard({ excludeId: lastShownCardId });
    return;
  }

  drawingInFlight = true;
  elements.drawBtn.disabled = true;
  elements.drawBtn.setAttribute('aria-busy', 'true');
  elements.drawBtn.classList.add('is-waiting');
  try {
    const starPosition = scene?.getTopStarScreenPosition() ?? {
      x: window.innerWidth * 0.65,
      y: window.innerHeight * 0.2,
    };
    await fx.deliverStar(starPosition.x, starPosition.y, { duration: 1050 });
    openRandomCard({ excludeId: lastShownCardId });
  } catch (error) {
    console.warn('Meteor delivery failed', error);
    openRandomCard({ excludeId: lastShownCardId });
  } finally {
    drawingInFlight = false;
    elements.drawBtn.disabled = false;
    elements.drawBtn.removeAttribute('aria-busy');
    elements.drawBtn.classList.remove('is-waiting');
  }
}

elements.drawBtn.addEventListener('click', drawCardWithMeteor);

elements.nextCardBtn.addEventListener('click', () => {
  openRandomCard({ excludeId: currentCard?.id ?? null, flip: true });
});

elements.emptyWriteBtn.addEventListener('click', () => {
  closeDialog(elements.cardDialog);
  composeTrigger = elements.emptyWriteBtn;
  openCompose();
});

elements.writeFromCardBtn.addEventListener('click', () => {
  stopMessageReveal();
  closeDialog(elements.cardDialog);
  composeTrigger = elements.writeFromCardBtn;
  openCompose();
});

elements.hideCardBtn.addEventListener('click', () => {
  if (!currentCard) return;
  const hiddenId = currentCard.id;
  store.hideCard(hiddenId);
  const remaining = store.getSnapshot().cards;
  if (remaining.length === 0) {
    openEmptyCard();
    showToast('这张贺卡不会再出现在你的星河里。');
    return;
  }
  const next = pickRandomCard(remaining, hiddenId);
  setCardDialogFilled(next, { flip: true });
  lastShownCardId = next.id;
  audio.chime('card');
  showToast('这张贺卡不会再出现在你的星河里。');
});

// ---------------------------------------------------------------------------
// Let the current greeting bloom into particle text in the night sky
// ---------------------------------------------------------------------------
elements.fireworkBtn.addEventListener('click', () => {
  if (!currentCard) return;
  const message = currentCard.message;
  stopMessageReveal();
  closeDialog(elements.cardDialog);
  if (!fx) {
    showToast('这片星空暂时没能绽开烟花，再试一次吧。');
    return;
  }
  fx.textFirework(message);
  scene?.celebrate();
  audio.chime('heart');
  showToast('祝福正在夜空中绽放 ✦', { duration: 4300 });
});

// ---------------------------------------------------------------------------
// Build and save a portrait star wish card with a real QR code
// ---------------------------------------------------------------------------
async function openPoster() {
  if (!currentCard || posterGenerating) return;
  posterGenerating = true;
  const originalLabel = elements.posterBtn.textContent;
  elements.posterBtn.disabled = true;
  elements.posterBtn.textContent = '正在画星愿卡…';
  const card = currentCard;
  try {
    await document.fonts?.load?.('110px "Ma Shan Zheng"', card.message);
    await document.fonts?.ready;
    const canvas = renderWishPoster({
      card,
      litCount: store.getSnapshot().litCount,
      url: PUBLIC_SITE_URL,
      dateText: formatDate(card.createdAt),
    });
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('poster blob was empty');
    if (posterUrl) URL.revokeObjectURL(posterUrl);
    posterBlob = blob;
    posterUrl = URL.createObjectURL(blob);
    posterFilename = `ranran-star-wish-${card.id.slice(0, 6)}.png`;
    elements.posterImage.src = posterUrl;
    elements.posterImage.alt = `专属星愿卡，来自${card.name}：${card.message.replace(/\s+/g, ' ').slice(0, 64)}`;
    try {
      await elements.posterImage.decode?.();
    } catch {
      // The browser can still paint the image normally if decode() is missing.
    }
    elements.posterStatus.textContent = '星愿卡已经生成，可以保存或分享。';
    openDialog(elements.posterDialog, { stack: true });
    audio.chime('card');
  } catch (error) {
    console.warn('Wish poster could not be drawn', error);
    showToast('星愿卡暂时没能画好，再试一次吧。');
  } finally {
    posterGenerating = false;
    elements.posterBtn.disabled = false;
    elements.posterBtn.textContent = originalLabel;
  }
}

elements.posterBtn.addEventListener('click', openPoster);

elements.downloadPosterBtn.addEventListener('click', () => {
  if (!posterBlob || !posterUrl) {
    showToast('星愿卡还在准备中，请稍等一下。');
    return;
  }
  const link = document.createElement('a');
  link.href = posterUrl;
  link.download = posterFilename;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  elements.posterStatus.textContent = '星愿卡已保存。';
  showToast('星愿卡已保存，可以发给朋友了。');
});

// ---------------------------------------------------------------------------
// Time-of-day light, shake-to-rain, star-dust doodles, and the constellation game
// ---------------------------------------------------------------------------
function applyTimeMood(mood) {
  if (!timeMoodLabel(mood) || mood === currentTimeMood) return;
  currentTimeMood = mood;
  document.body.dataset.timeMood = mood;
  elements.timeMood.textContent = timeMoodLabel(mood);
  scene?.setTimeMood(mood);
}

function refreshTimeMood({ announce = false } = {}) {
  const next = timeMoodForDate();
  if (next === currentTimeMood) return;
  applyTimeMood(next);
  if (announce) {
    showToast(`天色换了颜色 · ${timeMoodLabel(next)}的星河`, { duration: 3600 });
  }
}

function triggerTreeShake() {
  if (!scene) return false;
  const now = performance.now();
  if (now < shakeCooldownUntil) return false;
  if (!scene.introDone) scene.skipIntro();
  if (!scene.shakeTree()) return false;
  shakeCooldownUntil = now + 2400;
  const metrics = scene.getScreenMetrics();
  fx?.rainFromTree({
    centerX: (metrics.baseLeft.x + metrics.baseRight.x) / 2,
    topY: metrics.star.y + 16,
    baseY: metrics.base.y,
    halfWidth: Math.abs(metrics.baseRight.x - metrics.baseLeft.x) / 2,
  });
  [1, 3, 5].forEach((step, index) => {
    window.setTimeout(() => audio.chime('lit', step), index * 110);
  });
  showToast('树梢摇响了，落下一场星屑雨 ✦', { duration: 3200 });
  return true;
}

function enableDeviceMotionShake() {
  if (deviceMotionBound || typeof window.DeviceMotionEvent === 'undefined') return;
  const attach = () => {
    if (deviceMotionBound) return;
    deviceMotionBound = true;
    window.addEventListener('devicemotion', (event) => {
      const acceleration = event.accelerationIncludingGravity ?? event.acceleration;
      if (!acceleration) return;
      const force = Math.hypot(
        acceleration.x ?? 0,
        acceleration.y ?? 0,
        acceleration.z ?? 0,
      );
      const now = performance.now();
      if (force > 26 && now - lastDeviceShakeAt > 3500) {
        lastDeviceShakeAt = now;
        triggerTreeShake();
      }
    });
  };
  if (typeof window.DeviceMotionEvent.requestPermission === 'function') {
    window.DeviceMotionEvent.requestPermission()
      .then((result) => {
        if (result === 'granted') attach();
      })
      .catch(() => {});
  } else {
    attach();
  }
}

elements.shakeTreeBtn.addEventListener('click', () => {
  enableDeviceMotionShake();
  triggerTreeShake();
});

function setDoodleActive(active, { silent = false } = {}) {
  const next = Boolean(active);
  if (next === doodleActive) return;
  doodleActive = next;
  scene?.setDoodleMode(next);
  elements.doodleBtn.setAttribute('aria-pressed', String(next));
  elements.doodleBtn.textContent = next ? '结束涂鸦' : '星尘涂鸦';
  if (next) {
    if (!silent) {
      showToast('星尘涂鸦打开了。按住星空，画一条会飘散的星线。', { duration: 4200 });
    }
  } else if (!silent) {
    showToast('星尘涂鸦收好了，画过的星屑会慢慢飘散。', { duration: 2600 });
  }
}

elements.doodleBtn.addEventListener('click', () => {
  if (!doodleActive && !scene) {
    showToast('这片星空还没亮起来，暂时不能涂鸦。');
    return;
  }
  if (!doodleActive && scene && !scene.introDone) scene.skipIntro();
  setDoodleActive(!doodleActive);
});

const constellationState = {
  get shape() { return getConstellation(constellationShapeId); },
  get progress() { return constellationProgress; },
  get complete() { return constellationComplete; },
};

function updateConstellationBoard() {
  const shape = getConstellation(constellationShapeId);
  const nodes = [...elements.constellationNodes.children];
  nodes.forEach((node, index) => {
    node.classList.toggle('is-lit', index < constellationProgress);
    node.classList.toggle('is-next', !constellationComplete && index === constellationProgress);
    node.disabled = constellationComplete || index < constellationProgress;
    node.setAttribute(
      'aria-label',
      index < constellationProgress ? `第 ${index + 1} 颗星，已点亮` : `第 ${index + 1} 颗星`,
    );
  });
  elements.constellationLine.setAttribute(
    'points',
    constellationLinePoints(shape, constellationProgress, constellationComplete),
  );
  elements.constellationBoard.classList.toggle('is-complete', constellationComplete);
  elements.constellationReward.hidden = !constellationComplete;
  if (constellationComplete) {
    elements.constellationBlessing.textContent = constellationBlessing;
    elements.constellationHint.textContent = `你把「${shape.name}」连成了。`;
  } else if (constellationProgress === 0) {
    elements.constellationHint.textContent = '从第 1 颗星开始，按顺序点亮。';
  } else {
    elements.constellationHint.textContent = `已点亮 ${constellationProgress} / ${shape.nodes.length} 颗，下一颗是 ${constellationProgress + 1} 号。`;
  }
}

function renderConstellationShape(shapeId = constellationShapeId) {
  constellationShapeId = getConstellation(shapeId).id;
  constellationProgress = 0;
  constellationComplete = false;
  constellationBlessing = '';
  const shape = getConstellation(constellationShapeId);
  elements.gameTabs.forEach((tab) => {
    tab.setAttribute('aria-pressed', String(tab.dataset.shape === shape.id));
  });
  elements.constellationNodes.replaceChildren(...shape.nodes.map(([x, y], index) => {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'star-node';
    node.style.left = `${x}%`;
    node.style.top = `${y}%`;
    node.dataset.index = String(index);
    node.textContent = String(index + 1);
    node.setAttribute('aria-label', `第 ${index + 1} 颗星`);
    return node;
  }));
  elements.constellationBoard.classList.remove('is-complete', 'is-wrong');
  updateConstellationBoard();
}

elements.constellationNodes.addEventListener('click', (event) => {
  const node = event.target.closest('.star-node');
  if (!node || node.disabled || constellationComplete) return;
  const index = Number(node.dataset.index);
  const shape = getConstellation(constellationShapeId);
  if (index === constellationProgress) {
    constellationProgress += 1;
    if (constellationProgress === shape.nodes.length) {
      constellationComplete = true;
      constellationBlessing = pickConstellationBlessing(shape);
      audio.chime('heart');
    } else {
      audio.chime('lit', index + 1);
    }
    updateConstellationBoard();
    return;
  }
  constellationProgress = 0;
  constellationComplete = false;
  constellationBlessing = '';
  elements.constellationBoard.classList.remove('is-wrong');
  void elements.constellationBoard.offsetWidth;
  elements.constellationBoard.classList.add('is-wrong');
  window.setTimeout(() => elements.constellationBoard.classList.remove('is-wrong'), 420);
  updateConstellationBoard();
  elements.constellationHint.textContent = '顺序不对，星线重新连吧。从第 1 颗星开始。';
  audio.chime('close');
});

for (const tab of elements.gameTabs) {
  tab.addEventListener('click', () => {
    renderConstellationShape(tab.dataset.shape);
    audio.chime('card');
  });
}

elements.constellationAgainBtn.addEventListener('click', () => {
  renderConstellationShape();
  elements.constellationNodes.querySelector('.star-node')?.focus({ preventScroll: true });
});

function openConstellationGame(shapeId = constellationShapeId) {
  renderConstellationShape(shapeId);
  openDialog(elements.constellationDialog);
  audio.chime('open');
}

elements.constellationBtn.addEventListener('click', () => openConstellationGame());

renderConstellationShape('heart');

// ---------------------------------------------------------------------------
// Share and sound-adjacent chores
// ---------------------------------------------------------------------------
elements.shareBtn.addEventListener('click', async () => {
  fx?.burst(
    elements.shareBtn.getBoundingClientRect().left + 18,
    elements.shareBtn.getBoundingClientRect().top + 18,
    { count: 14, power: 0.8 },
  );
  const count = lastCountTarget;
  const sentence = `已有 ${count} 个椰蓉为domi点亮星星，你愿意一起为然然点亮这片星空吗？`;
  const shareData = {
    title: '把一整片橙光星河送给然然',
    text: sentence,
    url: window.location.href,
  };
  if (navigator.share) {
    try {
      await navigator.share(shareData);
      return;
    } catch (error) {
      if (error?.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(`${sentence}\n${window.location.href}`);
    showToast('分享文案和链接已复制，去把这片星河送给更多人吧。');
  } catch {
    window.prompt('复制链接，分享给朋友：', window.location.href);
  }
});

store.subscribe(renderState);
renderState(store.getSnapshot());
store.load().catch((error) => {
  console.warn('Could not connect to star relays', error);
  elements.syncText.textContent = '星河暂时没有回应，仍可点亮并写下贺卡，稍后会自动送出。';
  elements.syncNote.dataset.state = 'offline';
});

// People tend to leave a tab open while sharing the link. Refresh quietly when
// it returns to the foreground, and every so often while it stays visible.
window.setInterval(() => {
  if (document.visibilityState === 'visible') store.refresh();
}, 45000);
window.setInterval(() => {
  refreshTimeMood({ announce: true });
}, 60000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    store.refresh();
    refreshTimeMood({ announce: true });
  }
});

reduceMotionQuery.addEventListener?.('change', (event) => {
  reducedMotion = event.matches;
  if (fx) fx.reducedMotion = reducedMotion;
  scene?.setReducedMotion(reducedMotion);
  renderCount(lastCountTarget);
});

window.addEventListener('keydown', (event) => {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target;
  if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"]')) return;
  if (event.key.length !== 1) return;
  secretBuffer = (secretBuffer + event.key.toLowerCase()).slice(-16);
  if (secretBuffer.endsWith('ranran') && performance.now() - lastSecretAt > 10000) {
    lastSecretAt = performance.now();
    secretBuffer = '';
    scene?.triggerGoldenSnow(8000);
    fx?.burst(window.innerWidth * 0.52, window.innerHeight * 0.23, {
      count: 24,
      power: 1.1,
      star: true,
    });
    audio.chime('secret');
    showToast('金色雪花落下来了 ✦ 你找到了星河的小暗号。', { duration: 4600 });
  }
});

window.addEventListener('pagehide', (event) => {
  if (event.persisted) return;
  stopMessageReveal();
  if (posterUrl) URL.revokeObjectURL(posterUrl);
  store.destroy();
  scene?.destroy();
  fx?.destroy();
  audio.destroy();
});

// Expose a tiny hook for the smoke tests; no data or credentials live here.
if (['localhost', '127.0.0.1', '::1'].includes(window.location.hostname)) {
  window.__starTree = {
    campaign,
    store,
    scene,
    fx,
    audio,
    openCompose,
    openRandomCard,
    openCardById,
    openPoster,
    openConstellationGame,
    setDoodleActive,
    triggerTreeShake,
    applyTimeMood,
    constellationState,
    drawCardWithMeteor,
    get currentTimeMood() { return currentTimeMood; },
    get doodleActive() { return doodleActive; },
    get currentCard() { return currentCard; },
  };
}
