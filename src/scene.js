import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const TAU = Math.PI * 2;
const FOV = 38;
const TREE_BASE = -3.05;
const TREE_HEIGHT = 7.8;
const TREE_RADIUS = 2.75;
const STAR_Y = 4.9;
const INTRO_DURATION = 5.9;
const INTRO_TURNS = 4.25;

const TREE_PALETTE = [
  ['#983008', 16],
  ['#c8430e', 20],
  ['#ec5b14', 22],
  ['#ff7920', 18],
  ['#ff9835', 12],
  ['#ffb458', 8],
  ['#ffe0a0', 4],
];

const LIGHT_PALETTE = ['#ffe4ad', '#ffc772', '#fff0cd', '#ffb257', '#ff9443'];
const TINSEL_PALETTE = ['#ffb250', '#ffca75', '#ff9236', '#ffe0a2', '#ee6d20'];

const GALAXY_PALETTES = [
  [['#ff9e47', 24], ['#ff7829', 21], ['#ffba61', 20], ['#ffd587', 16], ['#e9865b', 8], ['#aabaff', 3], ['#ffefd0', 8]],
  [['#ffb15c', 23], ['#ff872f', 19], ['#ffd185', 21], ['#ffbe6a', 18], ['#f17d61', 8], ['#a1b1ff', 3], ['#fff1d9', 8]],
  [['#ffcf85', 22], ['#ffa546', 21], ['#ff7f2d', 18], ['#ffbb5e', 18], ['#e78b61', 9], ['#9faeff', 4], ['#fff3da', 8]],
  [['#ffa147', 22], ['#ffc576', 22], ['#ff792c', 20], ['#ffdf9d', 17], ['#e88e62', 8], ['#a8b7ff', 3], ['#fff0d4', 8]],
];

const GALAXY_HALO_PALETTE = [
  ['#b95320', 30],
  ['#8f3e1b', 24],
  ['#cf7733', 24],
  ['#566794', 10],
  ['#e6bd89', 12],
];

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function smoothstep(edge0, edge1, value) {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function wrapAngle(value) {
  return ((value % TAU) + TAU) % TAU;
}

function introEase(progress) {
  return 0.5 - 0.5 * Math.cos(Math.PI * clamp(progress, 0, 1));
}

/**
 * The two lights start at opposite sides of the tree's foot and wind in
 * opposite directions. 4.25 turns lets them meet at the very top.
 */
function clusterAt(s, clusterIndex) {
  const angle = clusterIndex === 0
    ? INTRO_TURNS * TAU * s
    : Math.PI - INTRO_TURNS * TAU * s;
  const radius = TREE_RADIUS * Math.pow(Math.max(0.001, 1 - s), 0.96) * 1.03 + 0.08;
  return {
    angle,
    radius,
    x: Math.cos(angle) * radius,
    y: TREE_BASE + s * (STAR_Y - TREE_BASE),
    z: Math.sin(angle) * radius,
  };
}

/**
 * A particle is released the next time one of the two lights swirls past its
 * final angle above the target height. Because both lights interleave, every
 * point has a pass within ~1/9th of the entrance. The particle then settles
 * into its place, making the tree grow from its foot towards the star.
 */
function emissionForTreePoint(x, y, z, phase) {
  const targetHeight = clamp((y - TREE_BASE) / TREE_HEIGHT, 0, 1);
  const targetAngle = wrapAngle(Math.atan2(z, x));
  let best = Infinity;
  let bestCluster = 0;

  for (let clusterIndex = 0; clusterIndex < 2; clusterIndex += 1) {
    const direction = clusterIndex === 0 ? 1 : -1;
    const start = clusterIndex === 0 ? 0 : Math.PI;
    const base = wrapAngle(direction * (targetAngle - start)) / (TAU * INTRO_TURNS);
    for (let pass = 0; pass <= Math.ceil(INTRO_TURNS); pass += 1) {
      const candidate = base + pass / INTRO_TURNS;
      if (candidate > 1.0001) break;
      if (candidate < targetHeight - 0.006) continue;
      if (candidate < best) {
        best = candidate;
        bestCluster = clusterIndex;
      }
      break;
    }
  }

  let emit;
  let clusterIndex;
  if (Number.isFinite(best)) {
    emit = Math.min(best, 0.92);
    clusterIndex = bestCluster;
  } else {
    // Points higher than the last pass (mostly the halo around the star) wait
    // for the lights to arrive, then unfold out of the two meeting points.
    clusterIndex = phase < 0.5 ? 0 : 1;
    emit = 0.84 + phase * 0.08;
  }

  const startPoint = clusterAt(emit, clusterIndex);
  return {
    emit,
    birth: [startPoint.x, startPoint.y, startPoint.z],
    clusterIndex,
  };
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng) {
  return (rng() + rng() + rng() + rng() - 2) / 1.0;
}

function weightedPick(rng, palette) {
  let total = 0;
  for (const [, weight] of palette) total += weight;
  let choice = rng() * total;
  for (const [color, weight] of palette) {
    choice -= weight;
    if (choice <= 0) return new THREE.Color(color);
  }
  return new THREE.Color(palette[0][0]);
}

function unitVector(rng) {
  const z = rng() * 2 - 1;
  const angle = rng() * TAU;
  const radius = Math.sqrt(Math.max(0, 1 - z * z));
  return [Math.cos(angle) * radius, Math.sin(angle) * radius, z];
}

class PointBatch {
  constructor(rng) {
    this.rng = rng;
    this.mode = 'ambient';
    this.positions = [];
    this.colors = [];
    this.sizes = [];
    this.phases = [];
    this.twinkles = [];
    this.births = [];
    this.emits = [];
    this.spans = [];
    this.shapes = [];
    this.count = 0;
  }

  add({
    x,
    y,
    z,
    color,
    size,
    twinkle = 0.65,
    shape = 0,
    intensity = 1,
  }) {
    const rng = this.rng;
    const phase = rng();
    this.positions.push(x, y, z);
    this.colors.push(color.r * intensity, color.g * intensity, color.b * intensity);
    this.sizes.push(size);
    this.phases.push(phase);
    this.twinkles.push(twinkle);
    this.shapes.push(shape);

    if (this.mode === 'tree') {
      const { emit, birth } = emissionForTreePoint(x, y, z, phase);
      const span = Math.min(0.07 + phase * 0.05, Math.max(0.035, 0.998 - emit));
      this.emits.push(emit);
      this.spans.push(span);
      this.births.push(...birth);
    } else {
      // The galaxy, far stars and sky are already there when the first frame
      // opens. They fade up through the page and never scatter in.
      this.emits.push(-1);
      this.spans.push(0.5);
      this.births.push(x, y, z);
    }
    this.count += 1;
  }

  build(material) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('aColor', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute('aSize', new THREE.Float32BufferAttribute(this.sizes, 1));
    geometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(this.phases, 1));
    geometry.setAttribute('aTwinkle', new THREE.Float32BufferAttribute(this.twinkles, 1));
    geometry.setAttribute('aBirth', new THREE.Float32BufferAttribute(this.births, 3));
    geometry.setAttribute('aEmit', new THREE.Float32BufferAttribute(this.emits, 1));
    geometry.setAttribute('aSpan', new THREE.Float32BufferAttribute(this.spans, 1));
    geometry.setAttribute('aShape', new THREE.Float32BufferAttribute(this.shapes, 1));
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.matrixAutoUpdate = true;
    return points;
  }
}

const VERTEX_SHADER = `
uniform float uTime;
uniform float uBuild;
uniform float uPixelScale;
uniform float uMotion;

attribute vec3 aColor;
attribute float aSize;
attribute float aPhase;
attribute float aTwinkle;
attribute vec3 aBirth;
attribute float aEmit;
attribute float aSpan;
attribute float aShape;

varying vec3 vColor;
varying float vAlpha;
varying float vShape;

void main() {
  float q = clamp((uBuild - aEmit) / aSpan, 0.0, 1.0);
  if (q <= 0.0001) {
    vColor = vec3(0.0);
    vAlpha = 0.0;
    vShape = 0.0;
    gl_PointSize = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  // A particle peels off a light, curls a little, then settles into its final
  // place. Once q reaches one, the tree is exactly where it was designed.
  float settle = q * q * (3.0 - 2.0 * q);
  vec3 p = mix(aBirth, position, settle);
  float arc = sin(3.14159265 * q);
  p.y += arc * 0.09 * uMotion;
  p.x += arc * cos(aPhase * 25.0) * 0.055 * uMotion;
  p.z += arc * sin(aPhase * 21.0) * 0.055 * uMotion;

  float breathe = sin(uTime * (0.44 + aPhase * 0.34) * uMotion + aPhase * 15.0);
  p.x += breathe * 0.014 * uMotion * settle;
  p.y += cos(uTime * (0.31 + aPhase * 0.28) * uMotion + aPhase * 9.0) * 0.019 * uMotion * settle;

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float wave = 0.5 + 0.5 * sin(uTime * (0.55 + aTwinkle * 1.1) * uMotion + aPhase * 24.0);
  float twinkle = mix(1.0, 0.52 + 0.78 * wave, aTwinkle);

  vColor = aColor;
  vAlpha = smoothstep(0.0, 0.22, q) * twinkle;
  vShape = aShape;

  float renderedSize = aSize * uPixelScale / max(-mv.z, 1.0);
  gl_PointSize = clamp(renderedSize, 1.15, 96.0);
  gl_Position = projectionMatrix * mv;
}
`;

const FRAGMENT_SHADER = `
varying vec3 vColor;
varying float vAlpha;
varying float vShape;

void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p) * 2.0;
  float soft = exp(-d * d * 3.4) * smoothstep(1.0, 0.34, d);
  float shape = soft;

  if (vShape > 0.5) {
    float horizontal = exp(-abs(p.y) * 72.0) * exp(-abs(p.x) * 3.2);
    float vertical = exp(-abs(p.x) * 72.0) * exp(-abs(p.y) * 3.2);
    float core = exp(-d * d * 13.0);
    shape = max(soft * 0.72, max(horizontal, vertical) * 0.86 + core * 0.8);
  }

  if (shape < 0.012) discard;
  gl_FragColor = vec4(vColor * vAlpha * shape, 1.0);
}
`;

function createTopStarTexture() {
  const size = 768;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const center = size / 2;
  ctx.translate(center, center);
  ctx.globalCompositeOperation = 'lighter';

  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 0.48);
  halo.addColorStop(0, 'rgba(255, 249, 228, 1)');
  halo.addColorStop(0.035, 'rgba(255, 226, 165, .94)');
  halo.addColorStop(0.13, 'rgba(255, 164, 76, .42)');
  halo.addColorStop(0.34, 'rgba(255, 104, 31, .11)');
  halo.addColorStop(0.7, 'rgba(255, 76, 15, .025)');
  halo.addColorStop(1, 'rgba(255, 70, 14, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(-center, -center, size, size);

  const drawRay = (angle, length, width) => {
    ctx.save();
    ctx.rotate(angle);
    const ray = ctx.createLinearGradient(-length, 0, length, 0);
    ray.addColorStop(0, 'rgba(255, 170, 76, 0)');
    ray.addColorStop(0.24, 'rgba(255, 198, 113, .28)');
    ray.addColorStop(0.5, 'rgba(255, 247, 225, .98)');
    ray.addColorStop(0.76, 'rgba(255, 198, 113, .28)');
    ray.addColorStop(1, 'rgba(255, 170, 76, 0)');
    ctx.fillStyle = ray;
    ctx.beginPath();
    ctx.moveTo(-length, 0);
    ctx.quadraticCurveTo(0, -width, length, 0);
    ctx.quadraticCurveTo(0, width, -length, 0);
    ctx.fill();
    ctx.restore();
  };

  for (let index = 0; index < 8; index += 1) {
    const long = index % 2 === 0;
    drawRay(index * Math.PI / 4 + Math.PI / 8 * (long ? 0 : 1), long ? 318 : 188, long ? 15 : 10);
  }

  const drawStar = (outer, inner, fillStyle, blur = 0) => {
    ctx.save();
    ctx.shadowColor = 'rgba(255, 167, 74, .95)';
    ctx.shadowBlur = blur;
    ctx.fillStyle = fillStyle;
    ctx.beginPath();
    for (let index = 0; index < 10; index += 1) {
      const radius = index % 2 === 0 ? outer : inner;
      const angle = -Math.PI / 2 + index * Math.PI / 5;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 132);
  glow.addColorStop(0, 'rgba(255, 252, 236, 1)');
  glow.addColorStop(0.36, 'rgba(255, 220, 148, .95)');
  glow.addColorStop(0.75, 'rgba(255, 148, 58, .35)');
  glow.addColorStop(1, 'rgba(255, 117, 36, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 132, 0, TAU);
  ctx.fill();
  drawStar(94, 35, 'rgba(255, 173, 75, .95)', 24);
  drawStar(79, 29, 'rgba(255, 239, 199, 1)', 12);

  const core = ctx.createRadialGradient(0, 0, 0, 0, 0, 26);
  core.addColorStop(0, 'rgba(255, 255, 250, 1)');
  core.addColorStop(0.45, 'rgba(255, 247, 220, .9)');
  core.addColorStop(1, 'rgba(255, 223, 155, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, TAU);
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

function createOrbTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const center = size / 2;
  ctx.translate(center, center);
  ctx.globalCompositeOperation = 'lighter';

  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 0.5);
  halo.addColorStop(0, 'rgba(255, 252, 236, 1)');
  halo.addColorStop(0.06, 'rgba(255, 238, 192, .98)');
  halo.addColorStop(0.16, 'rgba(255, 191, 100, .7)');
  halo.addColorStop(0.35, 'rgba(255, 126, 39, .24)');
  halo.addColorStop(0.65, 'rgba(255, 91, 21, .055)');
  halo.addColorStop(1, 'rgba(255, 76, 16, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(-center, -center, size, size);

  for (let index = 0; index < 4; index += 1) {
    ctx.save();
    ctx.rotate(index * Math.PI / 2 + Math.PI / 4);
    const length = index % 2 === 0 ? 210 : 145;
    const ray = ctx.createLinearGradient(-length, 0, length, 0);
    ray.addColorStop(0, 'rgba(255, 165, 69, 0)');
    ray.addColorStop(0.27, 'rgba(255, 196, 108, .2)');
    ray.addColorStop(0.5, 'rgba(255, 249, 230, .92)');
    ray.addColorStop(0.73, 'rgba(255, 196, 108, .2)');
    ray.addColorStop(1, 'rgba(255, 165, 69, 0)');
    ctx.fillStyle = ray;
    ctx.beginPath();
    ctx.moveTo(-length, 0);
    ctx.quadraticCurveTo(0, -13, length, 0);
    ctx.quadraticCurveTo(0, 13, -length, 0);
    ctx.fill();
    ctx.restore();
  }

  const core = ctx.createRadialGradient(0, 0, 0, 0, 0, 67);
  core.addColorStop(0, 'rgba(255, 255, 247, 1)');
  core.addColorStop(0.35, 'rgba(255, 246, 216, .95)');
  core.addColorStop(0.7, 'rgba(255, 195, 107, .32)');
  core.addColorStop(1, 'rgba(255, 149, 61, 0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, 67, 0, TAU);
  ctx.fill();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

function createGalaxyTexture() {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const center = size / 2;
  ctx.translate(center, center);
  ctx.globalCompositeOperation = 'lighter';

  const base = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 0.49);
  base.addColorStop(0, 'rgba(255, 194, 111, .57)');
  base.addColorStop(0.08, 'rgba(255, 139, 59, .37)');
  base.addColorStop(0.26, 'rgba(195, 78, 28, .15)');
  base.addColorStop(0.56, 'rgba(112, 46, 26, .055)');
  base.addColorStop(1, 'rgba(50, 25, 20, 0)');
  ctx.fillStyle = base;
  ctx.fillRect(-center, -center, size, size);

  const rng = mulberry32(7212026);
  for (let arm = 0; arm < 4; arm += 1) {
    const armOffset = arm * TAU / 4 + 0.35;
    for (let index = 0; index < 360; index += 1) {
      const radius = 42 + Math.pow(rng(), 0.78) * 425;
      const angle = armOffset + (radius / 430) * TAU * 0.63 + gaussian(rng) * (0.025 + radius / 430 * 0.04);
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      const blobSize = 10 + rng() * 23 + radius * 0.035;
      const alpha = (0.018 + rng() * 0.03) * (1 - radius / 560);
      const colors = [
        [255, 165, 78],
        [255, 197, 111],
        [255, 138, 58],
        [255, 224, 169],
      ];
      const [red, green, blue] = colors[Math.floor(rng() * colors.length)];
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, blobSize);
      gradient.addColorStop(0, `rgba(${red}, ${green}, ${blue}, ${alpha})`);
      gradient.addColorStop(1, `rgba(${red}, ${green}, ${blue}, 0)`);
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(x, y, blobSize, 0, TAU);
      ctx.fill();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

function addTree(batch, rng) {
  const paletteColor = () => weightedPick(rng, TREE_PALETTE);
  const tSample = () => 1 - Math.sqrt(1 - rng());
  const coneRadius = (t) => TREE_RADIUS * Math.pow(Math.max(0.001, 1 - t), 0.96);

  // The warm orange body of the tree: thousands of tiny points filling a soft cone.
  for (let index = 0; index < 15000; index += 1) {
    const t = tSample();
    const angle = rng() * TAU;
    const y = TREE_BASE + t * TREE_HEIGHT + gaussian(rng) * 0.045;
    const surface = 0.48 + 0.52 * Math.pow(rng(), 0.33);
    const ruffle = 1 + 0.045 * Math.sin(angle * 9 + t * 32);
    const radius = coneRadius(t) * surface * ruffle;
    batch.add({
      x: Math.cos(angle) * radius,
      y,
      z: Math.sin(angle) * radius,
      color: paletteColor(),
      size: 0.013 + rng() * 0.025,
      twinkle: 0.28 + rng() * 0.64,
      intensity: 0.3 + rng() * 0.24,
    });
  }

  // Four generous tinsel ribbons wind around the tree.
  const arms = 4;
  for (let index = 0; index < 17000; index += 1) {
    const arm = index % arms;
    const t = tSample();
    const angle = arm * TAU / arms + t * TAU * 4.65 + gaussian(rng) * 0.025;
    const y = TREE_BASE + t * TREE_HEIGHT + gaussian(rng) * 0.035;
    const radius = coneRadius(t) * 1.014 + gaussian(rng) * 0.042;
    const palette = [];
    const ribbonColor = TINSEL_PALETTE[arm];
    palette.push([ribbonColor, 50]);
    for (const color of TINSEL_PALETTE) palette.push([color, 8]);
    batch.add({
      x: Math.cos(angle) * radius,
      y,
      z: Math.sin(angle) * radius,
      color: weightedPick(rng, palette),
      size: 0.018 + rng() * 0.026,
      twinkle: 0.5 + rng() * 0.5,
      intensity: 0.55 + rng() * 0.27,
    });
  }

  // Little flecks along the silhouette make the branches feel feathery.
  for (let index = 0; index < 5500; index += 1) {
    const t = tSample();
    const angle = rng() * TAU;
    const radius = coneRadius(t) * (0.93 + rng() * 0.12);
    batch.add({
      x: Math.cos(angle) * radius,
      y: TREE_BASE + t * TREE_HEIGHT + gaussian(rng) * 0.07,
      z: Math.sin(angle) * radius,
      color: weightedPick(rng, [
        [TINSEL_PALETTE[Math.floor(rng() * TINSEL_PALETTE.length)], 60],
        ['#ff7a2a', 20],
        ['#fff1c8', 20],
      ]),
      size: 0.014 + rng() * 0.026,
      twinkle: 0.5 + rng() * 0.5,
      intensity: 0.46 + rng() * 0.32,
    });
  }

  // Bright little four-point lights scattered across the cone.
  for (let index = 0; index < 520; index += 1) {
    const t = 0.025 + rng() * 0.94;
    const angle = rng() * TAU;
    const radius = coneRadius(t) * (0.94 + rng() * 0.085);
    batch.add({
      x: Math.cos(angle) * radius,
      y: TREE_BASE + t * TREE_HEIGHT + gaussian(rng) * 0.035,
      z: Math.sin(angle) * radius,
      color: new THREE.Color(LIGHT_PALETTE[Math.floor(rng() * LIGHT_PALETTE.length)]),
      size: 0.052 + rng() * 0.052,
      twinkle: 0.9,
      shape: 1,
      intensity: 0.82 + rng() * 0.3,
    });
  }

  // A quiet halo around the star on top of the tree.
  for (let index = 0; index < 1900; index += 1) {
    const [dx, dy, dz] = unitVector(rng);
    const radius = Math.pow(rng(), 1.55) * 1.35;
    batch.add({
      x: dx * radius,
      y: STAR_Y + dy * radius * 0.82,
      z: dz * radius,
      color: weightedPick(rng, [
        ['#ffd07a', 28],
        ['#ffe8b5', 32],
        ['#ff9f40', 22],
        ['#fff6dc', 18],
      ]),
      size: 0.013 + rng() * 0.026,
      twinkle: 0.58 + rng() * 0.42,
      intensity: 0.44 + rng() * 0.3,
    });
  }

  // A handful of larger sparks slowly lift from the skirt of the tree.
  for (let index = 0; index < 170; index += 1) {
    const angle = rng() * TAU;
    const radius = 1.5 + rng() * 3.5;
    batch.add({
      x: Math.cos(angle) * radius,
      y: TREE_BASE + rng() * 2.6,
      z: Math.sin(angle) * radius,
      color: new THREE.Color(rng() > 0.45 ? '#ffb75d' : '#ffd992'),
      size: 0.028 + rng() * 0.04,
      twinkle: 0.8,
      shape: rng() > 0.62 ? 1 : 0,
      intensity: 0.52 + rng() * 0.28,
    });
  }
}

function addGalaxy(batch, rng) {
  // Dense amber heart of the galaxy.
  for (let index = 0; index < 7000; index += 1) {
    const radius = Math.pow(rng(), 1.75) * 4.7 + 0.12;
    const angle = rng() * TAU;
    const thickness = 0.05 + 0.34 * Math.exp(-radius / 2.2);
    batch.add({
      x: Math.cos(angle) * radius,
      y: gaussian(rng) * thickness,
      z: Math.sin(angle) * radius,
      color: weightedPick(rng, GALAXY_PALETTES[2]),
      size: 0.016 + rng() * 0.036,
      twinkle: 0.35 + rng() * 0.55,
      intensity: 0.45 + rng() * 0.24,
    });
  }

  // Four long log-spiral arms of star dust.
  for (let index = 0; index < 32000; index += 1) {
    const arm = index % 4;
    const radius = 2.05 + Math.pow(rng(), 0.71) * 11.2;
    const armOffset = arm * TAU / 4 + 0.35;
    const angle = armOffset
      + (radius - 2.05) * 0.53
      + gaussian(rng) * (0.036 + radius * 0.0085)
      + 0.085 * Math.sin(radius * 1.7 + arm * 1.8);
    const jitteredRadius = Math.max(0.8, radius + gaussian(rng) * (0.16 + radius * 0.012));
    const thickness = 0.055 + 0.2 * Math.exp(-radius / 3.2);
    batch.add({
      x: Math.cos(angle) * jitteredRadius,
      y: gaussian(rng) * thickness + 0.055 * Math.sin(angle * 3 + radius * 1.2),
      z: Math.sin(angle) * jitteredRadius,
      color: weightedPick(rng, GALAXY_PALETTES[arm]),
      size: 0.013 + rng() * 0.025,
      twinkle: 0.38 + rng() * 0.6,
      intensity: 0.4 + rng() * 0.26,
    });
  }

  // Larger four-point pinpricks, sprinkled through the arms and outer disk.
  for (let index = 0; index < 900; index += 1) {
    const radius = 1.1 + Math.pow(rng(), 0.68) * 12.3;
    const arm = Math.floor(rng() * 4);
    const onArm = rng() < 0.58;
    const angle = onArm
      ? arm * TAU / 4 + 0.35 + (radius - 2.05) * 0.53 + gaussian(rng) * 0.16
      : rng() * TAU;
    batch.add({
      x: Math.cos(angle) * radius,
      y: gaussian(rng) * 0.09,
      z: Math.sin(angle) * radius,
      color: weightedPick(rng, [
        ['#fff1cf', 35],
        ['#ffd28a', 25],
        ['#ffb76a', 20],
        ['#d7e0ff', 10],
        ['#ff9d80', 10],
      ]),
      size: 0.052 + rng() * 0.062,
      shape: 1,
      twinkle: 0.9,
      intensity: 0.62 + rng() * 0.32,
    });
  }

  // A soft cup of older, cooler dust envelopes the bright disk.
  for (let index = 0; index < 10500; index += 1) {
    const radius = 1.3 + Math.pow(rng(), 0.82) * 15.8;
    const angle = rng() * TAU;
    batch.add({
      x: Math.cos(angle) * radius,
      y: gaussian(rng) * (0.16 + radius * 0.024),
      z: Math.sin(angle) * radius,
      color: weightedPick(rng, GALAXY_HALO_PALETTE),
      size: 0.013 + rng() * 0.028,
      twinkle: 0.35 + rng() * 0.48,
      intensity: 0.28 + rng() * 0.16,
    });
  }
}

function addSky(batch, rng) {
  for (let index = 0; index < 1800; index += 1) {
    const angle = rng() * TAU;
    const radius = 7 + rng() * 24;
    const height = -6 + Math.pow(rng(), 0.8) * 22;
    const z = Math.sin(angle) * radius;
    batch.add({
      x: Math.cos(angle) * radius,
      y: height,
      z,
      color: weightedPick(rng, [
        ['#f1d6a4', 22],
        ['#c18451', 16],
        ['#ffb35e', 16],
        ['#a6b5e0', 20],
        ['#fff8ea', 26],
      ]),
      size: 0.028 + rng() * 0.082,
      twinkle: 0.55 + rng() * 0.45,
      shape: rng() > 0.93 ? 1 : 0,
      intensity: 0.32 + rng() * 0.3,
    });
  }
}

/**
 * The orange star tree and its galaxy. It owns one WebGL canvas and renders
 * the whole scene through a small bloom pass, with no image or model assets.
 */
export class StarScene {
  constructor(canvas, {
    reducedMotion = false,
    onFirstFrame = () => {},
    onBurst = () => {},
    onIntroComplete = () => {},
  } = {}) {
    this.canvas = canvas;
    this.reducedMotion = reducedMotion;
    this.onBurst = onBurst;
    this.onFirstFrame = onFirstFrame;
    this.onIntroComplete = onIntroComplete;
    this.firstFrameSent = false;
    this.elapsed = 0;
    this.lastTime = 0;
    this.raf = 0;
    this.dragRotation = 0;
    this.dragStartRotation = 0;
    this.targetRotation = 0;
    this.targetZoom = 0;
    this.currentZoom = 0;
    this.pointer = null;
    this.celebrateUntil = 0;
    this.layoutCache = { width: 1, height: 1, mobile: false };
    this.mobileSafeArea = null;
    this.compactLandscapeArea = null;
    this.introDone = reducedMotion;
    this.introCompletedAt = reducedMotion ? -10000 : 0;
    this.introRaw = reducedMotion ? 1 : 0;
    this.buildProgress = reducedMotion ? 1 : 0;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.setClearColor('#050302', 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#050302');
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 120);

    this.uniforms = {
      uTime: { value: 0 },
      uBuild: { value: reducedMotion ? 1 : 0 },
      uPixelScale: { value: 800 },
      uMotion: { value: reducedMotion ? 0.28 : 1 },
    };
    this.pointMaterial = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });

    this.world = new THREE.Group();
    this.scene.add(this.world);

    this.galaxyTilt = new THREE.Group();
    this.galaxyTilt.rotation.x = 0.135;
    this.world.add(this.galaxyTilt);
    this.galaxySpin = new THREE.Group();
    this.galaxyTilt.add(this.galaxySpin);
    this.galaxySpin.position.y = -3.27;

    this.treeGroup = new THREE.Group();
    this.world.add(this.treeGroup);

    const rng = mulberry32(20261225);
    this.galaxyBatch = new PointBatch(rng);
    addGalaxy(this.galaxyBatch, rng);
    this.galaxyPoints = this.galaxyBatch.build(this.pointMaterial);
    this.galaxySpin.add(this.galaxyPoints);

    this.treeBatch = new PointBatch(rng);
    this.treeBatch.mode = 'tree';
    addTree(this.treeBatch, rng);
    this.treePoints = this.treeBatch.build(this.pointMaterial);
    this.treeGroup.add(this.treePoints);

    this.skyBatch = new PointBatch(rng);
    addSky(this.skyBatch, rng);
    this.skyPoints = this.skyBatch.build(this.pointMaterial);
    this.scene.add(this.skyPoints);

    this.particleCount = this.galaxyBatch.count + this.treeBatch.count + this.skyBatch.count;

    this.galaxyGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 30),
      new THREE.MeshBasicMaterial({
        map: createGalaxyTexture(),
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      }),
    );
    this.galaxyGlow.rotation.x = -Math.PI / 2;
    this.galaxyGlow.position.y = -0.075;
    this.galaxyGlow.renderOrder = -3;
    this.galaxySpin.add(this.galaxyGlow);

    const starTexture = createTopStarTexture();
    this.starTexture = starTexture;
    this.starSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: starTexture,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      opacity: 0.86,
    }));
    this.starSprite.position.set(0, STAR_Y, 0);
    this.starSprite.scale.setScalar(1.85);
    this.starSprite.renderOrder = 20;
    this.treeGroup.add(this.starSprite);

    this.starHaloSprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: starTexture,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
      opacity: 0.1,
    }));
    this.starHaloSprite.position.set(0, STAR_Y, -0.1);
    this.starHaloSprite.scale.setScalar(3.6);
    this.starHaloSprite.renderOrder = 18;
    this.treeGroup.add(this.starHaloSprite);

    this.orbTexture = createOrbTexture();
    this.clusterOrbs = [0, 1].map((clusterIndex) => {
      const core = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.orbTexture,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        opacity: 0,
      }));
      core.position.set(0, TREE_BASE, 0);
      core.scale.setScalar(0.01);
      core.renderOrder = 26;
      core.visible = false;
      this.world.add(core);

      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.orbTexture,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        opacity: 0,
      }));
      halo.position.set(0, TREE_BASE, 0);
      halo.scale.setScalar(0.01);
      halo.renderOrder = 25;
      halo.visible = false;
      this.world.add(halo);

      return { core, halo, clusterIndex };
    });

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.5, 0.36);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.#bindEvents();
    this.resize();
    this.#setReducedIfNeeded();
    this.raf = requestAnimationFrame((time) => this.#animate(time));
  }

  #bindEvents() {
    this.boundResize = () => this.resize();
    window.addEventListener('resize', this.boundResize);
    this.boundVisibility = () => {
      this.lastTime = 0;
    };
    document.addEventListener('visibilitychange', this.boundVisibility);

    this.boundPointerDown = (event) => {
      if (event.button !== 0) return;
      this.pointer = {
        id: event.pointerId,
        startX: event.clientX,
        lastX: event.clientX,
        startTime: performance.now(),
        moved: false,
      };
      try {
        this.canvas.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is a nice-to-have, not required for rotation.
      }
    };
    this.boundPointerMove = (event) => {
      if (!this.pointer || event.pointerId !== this.pointer.id) return;
      const delta = event.clientX - this.pointer.lastX;
      this.pointer.lastX = event.clientX;
      if (Math.abs(event.clientX - this.pointer.startX) > 5) this.pointer.moved = true;
      this.targetRotation = clamp(this.targetRotation + delta * 0.0028, -0.72, 0.72);
    };
    this.boundPointerUp = (event) => {
      if (!this.pointer || event.pointerId !== this.pointer.id) return;
      const pointer = this.pointer;
      this.pointer = null;
      const wasQuick = performance.now() - pointer.startTime < 350;
      if (!pointer.moved && wasQuick) {
        if (!this.introDone && !this.reducedMotion) {
          this.skipIntro();
          return;
        }
        this.onBurst(event.clientX, event.clientY, 'dust');
      }
    };
    this.boundPointerCancel = () => {
      this.pointer = null;
    };
    this.boundWheel = (event) => {
      if (this.layoutCache.mobile) return;
      event.preventDefault();
      this.targetZoom = clamp(this.targetZoom + event.deltaY * 0.0022, -2.1, 2.4);
    };

    this.canvas.addEventListener('pointerdown', this.boundPointerDown);
    this.canvas.addEventListener('pointermove', this.boundPointerMove);
    this.canvas.addEventListener('pointerup', this.boundPointerUp);
    this.canvas.addEventListener('pointercancel', this.boundPointerCancel);
    this.canvas.addEventListener('wheel', this.boundWheel, { passive: false });
  }

  #setReducedIfNeeded() {
    if (this.reducedMotion) {
      this.elapsed = 8;
      this.uniforms.uTime.value = 8;
      this.uniforms.uBuild.value = 1;
      this.buildProgress = 1;
      this.introRaw = 1;
      this.introDone = true;
    }
  }

  resize() {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    const aspect = width / height;
    const compact = width <= 900 && Boolean(this.compactLandscapeArea);
    const mobile = width <= 900 && !compact;
    const dpr = Math.min(window.devicePixelRatio || 1, mobile ? 1.65 : 1.85);
    this.layoutCache = { width, height, mobile, compact };

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);

    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    let baseZ;
    if (compact) {
      this.world.position.x = 0;
      baseZ = this.#fitMobileCamera(
        this.compactLandscapeArea.top,
        this.compactLandscapeArea.bottom,
        { minTopFraction: 0.15, maxTopFraction: 0.32 },
      );
      this.world.position.x = (this.compactLandscapeArea.xFraction * 2 - 1) * baseZ * tanHalf * aspect;
    } else if (mobile) {
      this.world.position.x = 0;
      if (this.mobileSafeArea) {
        baseZ = this.#fitMobileCamera(this.mobileSafeArea.top, this.mobileSafeArea.bottom);
      } else {
        baseZ = clamp(TREE_RADIUS / (tanHalf * aspect * 0.8), 19.5, 28);
        this.world.position.y = -2.9;
      }
    } else {
      baseZ = 17.0;
      this.world.position.x = (0.665 * 2 - 1) * (baseZ * tanHalf * aspect);
      this.world.position.y = -0.36;
    }
    this.baseCameraZ = baseZ;
    this.currentZoom = this.targetZoom;
    this.camera.position.set(0, 2.05, baseZ);
    this.camera.lookAt(0, -0.1, 0);
    this.camera.updateProjectionMatrix();

    const drawingHeight = height * dpr;
    this.uniforms.uPixelScale.value = drawingHeight / (2 * tanHalf);
    this.bloomPass.setSize(width * dpr, height * dpr);
    this.bloomBaseStrength = mobile ? 0.36 : 0.42;
    this.bloomPass.strength = this.bloomBaseStrength;
  }

  /**
   * On narrow screens, fit the tree between the copy above and the action
   * buttons below. This keeps the star from sitting on top of the text even on
   * unexpectedly short phones. The camera is solved numerically because the
   * sky is perspective-projected.
   */
  #fitMobileCamera(topTarget, bottomTarget, {
    minTopFraction = 0.36,
    maxTopFraction = 0.54,
  } = {}) {
    const height = this.layoutCache.height;
    const camera = this.camera;
    const world = this.world;
    const tree = this.treeGroup;
    const testPoint = new THREE.Vector3();
    const targetTop = clamp(topTarget, height * minTopFraction, height * maxTopFraction);
    const targetBottom = clamp(bottomTarget, targetTop + 120, height * 0.95);

    const projectY = (localY, z, offsetY) => {
      camera.position.set(0, 2.05, z);
      camera.lookAt(0, -0.1, 0);
      world.position.set(0, offsetY, 0);
      camera.updateMatrixWorld(true);
      world.updateMatrixWorld(true);
      tree.updateMatrixWorld(true);
      testPoint.set(0, localY, 0);
      tree.localToWorld(testPoint);
      testPoint.project(camera);
      return (-testPoint.y * 0.5 + 0.5) * height;
    };

    const solveAt = (z) => {
      const starAtZero = projectY(STAR_Y, z, 0);
      const starAtOne = projectY(STAR_Y, z, 1);
      const slope = starAtOne - starAtZero;
      const offsetY = (targetTop - starAtZero) / (Math.abs(slope) < 0.001 ? -1 : slope);
      const baseAfter = projectY(TREE_BASE, z, offsetY);
      const starAfter = projectY(STAR_Y, z, offsetY);
      return { z, offsetY, baseAfter, starAfter };
    };

    let low = 13;
    let high = 58;
    for (let iteration = 0; iteration < 28; iteration += 1) {
      const mid = (low + high) / 2;
      const attempt = solveAt(mid);
      if (attempt.baseAfter > targetBottom) low = mid;
      else high = mid;
    }

    const result = solveAt((low + high) / 2);
    world.position.set(0, result.offsetY, 0);
    camera.position.set(0, 2.05, result.z);
    camera.lookAt(0, -0.1, 0);
    return result.z;
  }

  setMobileSafeArea(area) {
    this.mobileSafeArea = area;
    this.resize();
  }

  setCompactLandscapeArea(area) {
    this.compactLandscapeArea = area;
    this.resize();
  }

  #animate(time) {
    this.raf = requestAnimationFrame((next) => this.#animate(next));
    if (!this.lastTime) this.lastTime = time;
    const delta = Math.min(0.05, (time - this.lastTime) / 1000);
    this.lastTime = time;
    const speed = this.reducedMotion ? 0.34 : 1;
    this.elapsed += delta * speed;

    if (!this.introDone && !this.reducedMotion) {
      this.introRaw = Math.min(1, this.elapsed / INTRO_DURATION);
      this.buildProgress = introEase(this.introRaw);
      if (this.introRaw >= 1) this.#finishIntro(time);
    } else {
      this.introRaw = 1;
      this.buildProgress = 1;
    }
    this.uniforms.uBuild.value = this.buildProgress;

    const celebration = time < this.celebrateUntil
      ? 1 - (this.celebrateUntil - time) / 1600
      : 0;
    const sinceIntro = time - this.introCompletedAt;
    const introFlare = this.introDone && sinceIntro >= 0 && sinceIntro < 1500
      ? Math.pow(1 - sinceIntro / 1500, 2.4)
      : 0;
    this.uniforms.uTime.value = this.reducedMotion ? 8 + this.elapsed : this.elapsed;
    this.uniforms.uMotion.value = speed;

    this.targetRotation = clamp(this.targetRotation, -0.72, 0.72);
    this.dragRotation += (this.targetRotation - this.dragRotation) * Math.min(1, delta * 5.5);
    this.currentZoom += (this.targetZoom - this.currentZoom) * Math.min(1, delta * 4.5);
    const sway = this.reducedMotion ? 0 : Math.sin(this.elapsed * 0.13) * 0.022;
    this.world.rotation.y = this.dragRotation + sway;
    this.galaxySpin.rotation.y = this.elapsed * (this.reducedMotion ? 0.01 : 0.028)
      + celebration * 0.06 + introFlare * 0.025;
    this.treeGroup.rotation.y = this.reducedMotion ? 0 : Math.sin(this.elapsed * 0.2) * 0.022;

    // Two warm lights climb the cone in opposite directions and leave every
    // particle behind them. They fade as they meet, handing the light to the
    // star at the top.
    const orbAppear = !this.introDone && !this.reducedMotion
      ? smoothstep(0, 0.06, this.introRaw) * (1 - smoothstep(0.94, 1, this.introRaw))
      : 0;
    for (const orb of this.clusterOrbs) {
      if (orbAppear < 0.008) {
        orb.core.visible = false;
        orb.halo.visible = false;
        continue;
      }
      const position = clusterAt(this.buildProgress, orb.clusterIndex);
      const pulse = 0.95 + 0.055 * Math.sin(this.elapsed * 11 + orb.clusterIndex * 2.3);
      orb.core.visible = true;
      orb.halo.visible = true;
      orb.core.position.set(position.x, position.y, position.z);
      orb.halo.position.set(position.x, position.y, position.z - 0.03);
      orb.core.scale.setScalar(Math.max(0.001, 0.8 * pulse * orbAppear));
      orb.core.material.opacity = 0.96 * orbAppear;
      orb.halo.scale.setScalar(Math.max(0.001, 2.7 * pulse * orbAppear));
      orb.halo.material.opacity = 0.19 * orbAppear;
    }

    const reveal = this.introDone ? 1 : smoothstep(0.78, 0.97, this.buildProgress);
    const starBreath = 1 + 0.035 * Math.sin(this.elapsed * 1.28);
    this.starSprite.scale.setScalar(
      (0.3 + 0.7 * reveal) * 1.85 * starBreath + celebration * 0.35 + introFlare * 0.8,
    );
    this.starSprite.material.opacity = clamp(
      (0.84 + 0.035 * Math.sin(this.elapsed * 1.1)) * reveal + introFlare * 0.12,
      0,
      1,
    );
    this.starHaloSprite.scale.setScalar(
      (0.3 + 0.7 * reveal) * 3.6 * (1 + 0.04 * Math.sin(this.elapsed * 0.7))
      + celebration * 0.6 + introFlare * 1.6,
    );
    this.starHaloSprite.material.opacity = 0.095 * reveal + celebration * 0.06 + introFlare * 0.1;
    this.galaxyGlow.material.opacity = 0.53 + 0.04 * Math.sin(this.elapsed * 0.5)
      + celebration * 0.06 + introFlare * 0.06;
    this.bloomPass.strength = this.bloomBaseStrength + introFlare * 0.2 + celebration * 0.08;

    if (Math.abs(this.currentZoom - this.targetZoom) > 0.002) {
      this.camera.position.z = this.baseCameraZ + this.currentZoom;
      this.camera.lookAt(0, -0.1, 0);
    } else {
      this.camera.position.z = this.baseCameraZ + this.currentZoom;
    }

    this.composer.render();
    if (!this.firstFrameSent) {
      this.firstFrameSent = true;
      this.onFirstFrame();
    }
  }

  #finishIntro(time) {
    if (this.introDone) return;
    this.introDone = true;
    this.introCompletedAt = time;
    this.introRaw = 1;
    this.buildProgress = 1;
    this.uniforms.uBuild.value = 1;
    this.onIntroComplete?.();
  }

  skipIntro() {
    if (this.introDone) return false;
    this.elapsed = Math.max(this.elapsed, INTRO_DURATION);
    this.#finishIntro(performance.now());
    return true;
  }

  celebrate() {
    this.celebrateUntil = performance.now() + 1600;
  }

  getTopStarScreenPosition() {
    const point = new THREE.Vector3(0, STAR_Y, 0);
    this.treeGroup.localToWorld(point);
    point.project(this.camera);
    return {
      x: (point.x * 0.5 + 0.5) * window.innerWidth,
      y: (-point.y * 0.5 + 0.5) * window.innerHeight,
    };
  }

  getScreenMetrics() {
    this.scene.updateMatrixWorld(true);
    const project = (x, y, z) => {
      const point = new THREE.Vector3(x, y, z);
      this.treeGroup.localToWorld(point);
      point.project(this.camera);
      return {
        x: (point.x * 0.5 + 0.5) * window.innerWidth,
        y: (-point.y * 0.5 + 0.5) * window.innerHeight,
      };
    };
    return {
      star: project(0, STAR_Y, 0),
      top: project(0, STAR_Y + 0.9, 0),
      base: project(0, TREE_BASE, 0),
      baseLeft: project(-TREE_RADIUS, TREE_BASE, 0),
      baseRight: project(TREE_RADIUS, TREE_BASE, 0),
    };
  }

  setReducedMotion(value) {
    this.reducedMotion = value;
    this.uniforms.uMotion.value = value ? 0.28 : 1;
    if (value && !this.introDone) {
      this.elapsed = Math.max(this.elapsed, INTRO_DURATION);
      this.#finishIntro(performance.now());
    }
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.boundResize);
    document.removeEventListener('visibilitychange', this.boundVisibility);
    this.canvas.removeEventListener('pointerdown', this.boundPointerDown);
    this.canvas.removeEventListener('pointermove', this.boundPointerMove);
    this.canvas.removeEventListener('pointerup', this.boundPointerUp);
    this.canvas.removeEventListener('pointercancel', this.boundPointerCancel);
    this.canvas.removeEventListener('wheel', this.boundWheel);
    this.pointMaterial?.dispose();
    this.galaxyGlow?.geometry.dispose();
    this.galaxyGlow?.material.map?.dispose();
    this.galaxyGlow?.material.dispose();
    this.starSprite?.material.dispose();
    this.starHaloSprite?.material.dispose();
    this.starTexture?.dispose();
    this.clusterOrbs?.forEach((orb) => {
      orb.core.material.dispose();
      orb.halo.material.dispose();
    });
    this.orbTexture?.dispose();
    this.galaxyPoints?.geometry.dispose();
    this.treePoints?.geometry.dispose();
    this.skyPoints?.geometry.dispose();
    this.composer?.dispose?.();
    this.renderer?.dispose();
  }
}
