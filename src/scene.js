import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildSheepCloud } from './lib/sheep-cloud.js';

const TAU = Math.PI * 2;
const FOV = 38;
const TREE_BASE = -3.05;
const TREE_HEIGHT = 7.8;
const TREE_RADIUS = 2.75;
const STAR_Y = 4.9;
const INTRO_DURATION = 5.9;
const INTRO_TURNS = 4.25;

const TIME_BACKGROUNDS = {
  dawn: '#120a12',
  day: '#0b0806',
  dusk: '#0b0502',
  night: '#040817',
};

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

function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * A greeting card becomes a small lantern tied to a stable spot on the cone.
 * The position depends only on the event id, so it does not move on reloads.
 */
function lanternTransformFor(card) {
  const heightHash = hashString(`${card.id}:height`);
  const angleHash = hashString(`${card.id}:angle`);
  const radiusHash = hashString(`${card.id}:radius`);
  const t = 0.15 + (heightHash / 4294967295) * 0.75;
  const angle = (angleHash / 4294967295) * TAU;
  const surface = TREE_RADIUS * Math.pow(Math.max(0.001, 1 - t), 0.96);
  const radius = surface * (0.96 + (radiusHash / 4294967295) * 0.055);
  return {
    x: Math.cos(angle) * radius,
    y: TREE_BASE + t * TREE_HEIGHT,
    z: Math.sin(angle) * radius,
    angle,
    t,
    baseScale: 0.44 + (heightHash % 1000) / 1000 * 0.18,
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
    // Only the tree batch is swapped into the ram. Other batches carry the
    // same attributes with a -1 group so the shared vertex shader skips them.
    geometry.setAttribute('aSheep', new THREE.Float32BufferAttribute(new Float32Array(this.count * 3), 3));
    geometry.setAttribute('aSheepColor', new THREE.Float32BufferAttribute(new Float32Array(this.count * 3), 3));
    geometry.setAttribute('aSheepColorFront', new THREE.Float32BufferAttribute(new Float32Array(this.count * 3), 3));
    geometry.setAttribute('aSheepColorBack', new THREE.Float32BufferAttribute(new Float32Array(this.count * 3), 3));
    geometry.setAttribute('aSheepGroup', new THREE.Float32BufferAttribute(new Float32Array(this.count).fill(-1), 1));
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
uniform float uSheep;
uniform float uSheepDir;
uniform float uSheepView;

attribute vec3 aColor;
attribute float aSize;
attribute float aPhase;
attribute float aTwinkle;
attribute vec3 aBirth;
attribute float aEmit;
attribute float aSpan;
attribute float aShape;
attribute vec3 aSheep;
attribute vec3 aSheepColor;
attribute vec3 aSheepColorFront;
attribute vec3 aSheepColorBack;
attribute float aSheepGroup;

varying vec3 vColor;
varying float vAlpha;
varying float vShape;

#define SHEEP_TAU 6.283185307179586

vec3 sheepTurnY(vec3 p, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z);
}

vec3 sheepWoolBall(float b) {
  float a = b / 7.0 * SHEEP_TAU + 0.45;
  return vec3(cos(a) * 0.92, -1.28 + 0.22 * sin(b * 2.1 + 0.8), sin(a) * 0.34);
}

/*
 * Tree -> ram:
 *   charge light sweep -> star burst -> canopy snow -> 7 wool balls -> ram.
 * Ram -> tree:
 *   shake the fleece -> helical updraft -> crown, trunk, ornaments -> light.
 *
 * A and B are in the same compact design space as the site's tree (the
 * shader divides the site scale out again below). This keeps all offsets
 * easy to compare with the animation notes.
 */
vec3 sheepMorph(
  vec3 AWorld, vec3 BWorld, vec3 ACol, vec3 BCol,
  float group, float phase, float time, out vec3 outColor
) {
  vec3 A = (AWorld - vec3(0.0, 0.27, 0.0)) / 1.42;
  vec3 B = (BWorld - vec3(0.0, 0.27, 0.0)) / 1.42;
  vec4 Ac = vec4(ACol, 1.0);
  vec4 Bc = vec4(BCol, 1.0);

  float seed = phase * 97.13 + 3.71;
  float h1 = fract(sin(seed) * 43758.5453);
  float h2 = fract(sin(seed * 1.371 + 8.2) * 43758.5453);
  float h3 = fract(sin(seed * 1.733 + 19.4) * 43758.5453);
  float h4 = fract(sin(seed * 2.183 + 31.7) * 43758.5453);

  bool head = group > 0.5 && group < 1.5;
  bool canopy = group < 1.5 || (group > 5.5 && group < 6.5) || group > 7.5;
  bool trunk = group > 1.5 && group < 2.5;
  bool orn = group > 2.5 && group < 5.5;
  bool star = group > 6.5 && group < 7.5;
  bool eye = group > 2.5 && group < 4.5;
  bool bell = group > 4.5 && group < 5.5;
  bool headThing = head || star || eye;
  bool glowThing = eye || bell;

  float normY = clamp((A.y + 2.43) / 5.75, 0.0, 1.0);
  vec3 posW = A;
  vec4 colW = Ac;

  if (uSheepDir > 0.0) {
    float tf = uSheep * 4.5;

    if (uSheep > 0.0001) {
      // Charge: a warm light climbs the cone, baubles brighten, the star blinks.
      if (tf < 0.90) {
        float wv = clamp(tf / 0.58, 0.0, 1.0);
        float lit = smoothstep(-0.05, 0.12, wv - normY);
        float fade = 1.0 - smoothstep(0.56, 0.90, tf);
        float gl = lit * fade;
        colW.rgb = mix(colW.rgb, vec3(1.0, 0.86, 0.55), 0.34 * gl);
        colW.rgb *= 1.0 + 0.95 * gl;
        if (orn) colW.rgb += vec3(1.0, 0.54, 0.14) * gl * 0.50;
        if (star) {
          float blink = 0.5 + 0.5 * cos(tf * SHEEP_TAU * 3.7);
          colW.rgb *= 1.0 + 2.2 * blink * (1.0 - smoothstep(0.50, 0.80, tf));
        }
      }

      if (tf >= 0.55) {
        float lift = smoothstep(3.62, 4.18, tf);
        vec3 Bt = B + (headThing ? vec3(0.0, -0.30 * (1.0 - lift), 0.0) : vec3(0.0));

        // The horn pigment leaves as snow together with the fleece. Only the
        // star sprite itself bursts; the particle field as a whole does not.
        if (canopy || star) {
          float fallStart = 0.62 + 0.30 * h4 + (head ? 0.12 : 0.0);
          float fallEnd = fallStart + 0.84 + 0.44 * h2;
          float fs = smoothstep(fallStart, fallEnd, tf);
          float sa = h1 * SHEEP_TAU;
          float sr = sqrt(h2) * 1.65;
          vec3 snow = vec3(cos(sa) * sr, -2.12 + 0.42 * h3, sin(sa) * sr * 0.55);

          vec3 p = mix(A, snow, fs);
          p += vec3(sin(sa + tf * 1.5), 0.0, cos(sa * 1.3 + tf * 1.7)) * (0.26 * sin(3.14159265 * fs));
          p.y -= 0.10 * sin(3.14159265 * fs);
          colW.rgb = mix(colW.rgb, vec3(1.0, 0.92, 0.80), fs * 0.92);
          colW.rgb *= 1.0 + 0.24 * fs;

          float gi = smoothstep(2.10 + 0.25 * h3, 2.95 + 0.25 * h4, tf);
          vec3 ball = sheepWoolBall(floor(h1 * 7.0)) + vec3(
            cos(sa * 1.7), sin(sa * 2.3 + 1.0), sin(sa * 1.3)
          ) * (0.17 + 0.14 * h2);
          p = mix(p, ball, gi);
          p = sheepTurnY(p - vec3(0.0, -1.55, 0.0), 0.85 * sin(3.14159265 * gi))
            + vec3(0.0, -1.55, 0.0);

          float g2 = smoothstep(3.00 + 0.12 * h4, 4.25, tf);
          vec3 p2 = mix(p, Bt, g2);
          p2 += vec3(cos(sa + g2 * 5.5), 0.20 * sin(g2 * 7.0 + h2 * SHEEP_TAU),
                     sin(sa + g2 * 5.5)) * (0.12 * sin(3.14159265 * g2));
          posW = p2;
          colW.rgb = mix(colW.rgb, Bc.rgb, g2);
        } else if (trunk) {
          float gl = smoothstep(2.20 + 0.25 * h1, 4.10 + 0.10 * h2, tf);
          vec3 p = mix(A, B, gl);
          p += vec3(cos(h3 * SHEEP_TAU + gl * 5.0), 0.20 * sin(gl * 7.0),
                    sin(h3 * SHEEP_TAU + gl * 5.0)) * (0.24 * sin(3.14159265 * gl));
          posW = p;
          colW.rgb = mix(colW.rgb, Bc.rgb, gl);
        } else if (orn) {
          float go = smoothstep(1.65 + 0.25 * h2, 3.50 + 0.30 * h1, tf);
          vec3 p = mix(A, Bt, go);
          p += vec3(cos(h3 * SHEEP_TAU + go * 6.0), 0.25 * sin(go * 7.0 + h1 * SHEEP_TAU),
                    sin(h3 * SHEEP_TAU + go * 6.0)) * (0.32 * sin(3.14159265 * go));
          posW = p;
          colW.rgb = mix(colW.rgb, Bc.rgb, go);
        }
      }
    }

    if (uSheep > 0.999) {
      vec3 sc = vec3(0.0, -0.18, 0.0);
      posW = sc + (posW - sc) * (1.0 + 0.012 * sin(time * 2.15));
      if (glowThing) colW.rgb *= 1.0 + 0.16 * (0.5 + 0.5 * sin(time * 2.7));
    }
  } else {
    float qtf = uSheep * 4.5;

    float contract = smoothstep(0.0, 0.12, qtf) * (1.0 - smoothstep(0.12, 0.30, qtf));
    float puff = smoothstep(0.12, 0.32, qtf) * (1.0 - smoothstep(0.42, 0.82, qtf));
    float sca = 1.0 - 0.045 * contract + 0.060 * puff;
    vec3 sc = vec3(0.0, -0.18, 0.0);
    vec3 radial = normalize(B - sc + vec3(0.0001));
    vec3 shaken = sc + (B - sc) * sca + radial * (0.17 + 0.24 * h1) * puff;
    shaken += vec3(sin(h2 * SHEEP_TAU + qtf * 6.0), 0.0, cos(h3 * SHEEP_TAU + qtf * 6.0))
      * (0.12 * puff);

    vec3 p = shaken;
    float u = 0.0;
    if (canopy) {
      u = smoothstep(0.25 + 0.18 * h1, 2.95 + 0.45 * h2, qtf);
    } else if (trunk) {
      u = smoothstep(1.50 + 0.20 * h1, 3.35 + 0.15 * h2, qtf);
    } else if (orn) {
      u = smoothstep(2.15 + 0.20 * h1, 3.45 + 0.16 * h2, qtf);
    } else if (star) {
      u = smoothstep(2.35 + 0.20 * h1, 3.55 + 0.20 * h2, qtf);
    }

    float r0 = length(shaken.xz);
    float r1 = length(A.xz);
    float a0 = atan(shaken.z, shaken.x);
    float a1 = atan(A.z, A.x);
    float twist = 1.35 * SHEEP_TAU * sin(3.14159265 * u);
    float rr = mix(r0, r1, u) + 0.24 * sin(3.14159265 * u) * sin(h2 * SHEEP_TAU + u * 7.0);
    float aa = mix(a0, a1, u) + twist;
    float yy = mix(shaken.y, A.y, u) + 0.28 * sin(3.14159265 * u) * sin(h2 * SHEEP_TAU + u * 6.0);
    vec3 spiral = vec3(cos(aa) * rr, yy, sin(aa) * rr);
    spiral += vec3(sin(h3 * SHEEP_TAU + u * 8.0), 0.0, cos(h1 * SHEEP_TAU + u * 8.0))
      * (0.17 * sin(3.14159265 * u));
    // Only the fleece follows the full helical updraft. Trunk/legs, horn and
    // eye particles rise on distinct paths: straighter, later, with their
    // own small arcs. This avoids one global "spin then gather" move.
    if (!canopy) {
      spiral = mix(shaken, A, u);
      if (trunk) {
        spiral.x += 0.07 * sin(3.14159265 * u) * sin(h1 * SHEEP_TAU + u * 4.0);
        spiral.z += 0.07 * sin(3.14159265 * u) * cos(h2 * SHEEP_TAU + u * 4.0);
      } else if (star) {
        spiral.x += 0.14 * sin(3.14159265 * u) * sin(h1 * SHEEP_TAU + u * 5.0);
        spiral.z += 0.14 * sin(3.14159265 * u) * cos(h2 * SHEEP_TAU + u * 5.0);
        spiral.y += 0.20 * sin(3.14159265 * u);
      }
    }
    if (u > 0.0) p = mix(shaken, spiral, smoothstep(0.0, 0.05, u));

    colW.rgb = mix(Bc.rgb, Ac.rgb, u);
    colW.rgb = mix(colW.rgb, vec3(1.0, 0.94, 0.85), 0.24 * puff);
    posW = p;

    if (qtf > 3.10) {
      float wv = clamp((qtf - 3.10) / 0.72, 0.0, 1.0);
      float lit = smoothstep(-0.05, 0.12, wv - normY);
      float fade = 1.0 - smoothstep(3.88, 4.42, qtf);
      float gl = lit * fade;
      colW.rgb = mix(colW.rgb, vec3(1.0, 0.86, 0.55), 0.30 * gl);
      colW.rgb *= 1.0 + 0.85 * gl;
      if (orn) colW.rgb += vec3(1.0, 0.54, 0.14) * gl * 0.50;
    }

    if (star) {
      float sb = sin(clamp((qtf - 3.85) / 0.65, 0.0, 1.0) * 3.14159265);
      vec3 sd = normalize(A - vec3(0.0, 2.85, 0.0) + vec3(0.0001));
      posW += sd * sb * (0.44 + 0.40 * h1);
      colW.rgb *= 1.0 + 1.30 * sb;
      colW.rgb += vec3(1.0, 0.72, 0.30) * sb * 0.25;
    }
  }

  outColor = colW.rgb;
  return posW * 1.42 + vec3(0.0, 0.27, 0.0);
}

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

  // The tree batch owns the tree<->ram morph; every other batch has group -1
  // and skips it. The original tree is untouched when uSheep is zero.
  vec3 morphColor = aColor;
  if (aSheepGroup > -0.5) {
    p = sheepMorph(
      p, aSheep, aColor, aSheepColor, aSheepGroup, aPhase, uTime, morphColor
    );
    // As the cloud turns, its visible surface swaps from the side painting
    // to the actual front painting at +90°, and to the back painting at -90°.
    // The blend only applies at the settled sheep, so the tree morph keeps
    // its own colour choreography.
    float facing = sin(uSheepView);
    float viewBlend = smoothstep(0.28, 0.92, abs(facing))
      * smoothstep(0.82, 0.99, uSheep);
    vec3 viewColor = facing >= 0.0 ? aSheepColorFront : aSheepColorBack;
    morphColor = mix(morphColor, viewColor, viewBlend);
  }

  float breathe = sin(uTime * (0.44 + aPhase * 0.34) * uMotion + aPhase * 15.0);
  p.x += breathe * 0.014 * uMotion * settle;
  p.y += cos(uTime * (0.31 + aPhase * 0.28) * uMotion + aPhase * 9.0) * 0.019 * uMotion * settle;

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float wave = 0.5 + 0.5 * sin(uTime * (0.55 + aTwinkle * 1.1) * uMotion + aPhase * 24.0);
  float twinkle = mix(1.0, 0.52 + 0.78 * wave, aTwinkle);

  vColor = morphColor;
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

const SNOW_VERTEX_SHADER = `
uniform float uTime;
uniform float uPixelScale;
uniform float uMotion;
uniform float uSnowAppear;
uniform float uGold;

attribute float aPhase;
attribute float aSize;
attribute float aSpeed;

varying float vAlpha;
varying vec3 vColor;

void main() {
  float range = 18.0;
  float top = 9.5;
  float fall = mod(aPhase * range + uTime * aSpeed * uMotion, range);
  vec3 p = position;
  p.y = top - fall;
  p.x += sin(uTime * (0.2 + aPhase * 0.36) * uMotion + aPhase * 22.0) * (0.45 + aPhase * 0.85);
  p.z += cos(uTime * (0.16 + aPhase * 0.28) * uMotion + aPhase * 17.0) * 0.35;

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float shimmer = 0.58 + 0.42 * sin(uTime * (0.75 + aPhase * 1.1) * uMotion + aPhase * 36.0);
  vAlpha = uSnowAppear * shimmer * mix(0.58, 0.94, uGold);
  vColor = mix(vec3(0.68, 0.78, 0.96), vec3(1.0, 0.72, 0.32), uGold);
  gl_PointSize = clamp(aSize * uPixelScale / max(-mv.z, 1.0), 1.0, 26.0);
  gl_Position = projectionMatrix * mv;
}
`;

const SNOW_FRAGMENT_SHADER = `
varying float vAlpha;
varying vec3 vColor;

void main() {
  if (vAlpha < 0.005) discard;
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p) * 2.0;
  float shape = smoothstep(1.0, 0.2, d);
  if (shape < 0.012) discard;
  gl_FragColor = vec4(vColor * vAlpha * shape, 1.0);
}
`;

const FIREFLY_VERTEX_SHADER = `
uniform float uTime;
uniform float uPixelScale;
uniform float uMotion;
uniform float uFireflyAppear;

attribute float aPhase;
attribute float aSize;
attribute vec3 aColor;

varying float vAlpha;
varying vec3 vColor;

void main() {
  vec3 p = position;
  p.x += sin(uTime * (0.12 + aPhase * 0.1) * uMotion + aPhase * 31.0) * 0.55;
  p.y += cos(uTime * (0.1 + aPhase * 0.09) * uMotion + aPhase * 23.0) * 0.38;
  p.z += sin(uTime * (0.08 + aPhase * 0.08) * uMotion + aPhase * 19.0) * 0.4;

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float wave = 0.5 + 0.5 * sin(uTime * (0.65 + aPhase * 1.2) * uMotion + aPhase * 50.0);
  vAlpha = uFireflyAppear * (0.28 + 0.72 * wave);
  vColor = aColor;
  gl_PointSize = clamp(aSize * uPixelScale / max(-mv.z, 1.0), 1.2, 46.0);
  gl_Position = projectionMatrix * mv;
}
`;

const FIREFLY_FRAGMENT_SHADER = `
varying float vAlpha;
varying vec3 vColor;

void main() {
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p) * 2.0;
  float soft = exp(-d * d * 3.4) * smoothstep(1.0, 0.34, d);
  float horizontal = exp(-abs(p.y) * 72.0) * exp(-abs(p.x) * 3.4);
  float vertical = exp(-abs(p.x) * 72.0) * exp(-abs(p.y) * 3.4);
  float core = exp(-d * d * 13.0);
  float shape = max(soft * 0.65, max(horizontal, vertical) * 0.88 + core * 0.76);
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

function createLanternTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const center = size / 2;
  ctx.translate(center, center);
  ctx.globalCompositeOperation = 'lighter';

  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 250);
  halo.addColorStop(0, 'rgba(255, 250, 230, .95)');
  halo.addColorStop(0.12, 'rgba(255, 218, 143, .62)');
  halo.addColorStop(0.34, 'rgba(255, 152, 63, .2)');
  halo.addColorStop(0.66, 'rgba(255, 108, 31, .05)');
  halo.addColorStop(1, 'rgba(255, 100, 28, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(-center, -center, size, size);

  ctx.save();
  ctx.shadowColor = 'rgba(255, 180, 88, .95)';
  ctx.shadowBlur = 26;
  ctx.strokeStyle = 'rgba(255, 209, 140, .9)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, 153, 0, TAU);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255, 234, 190, .45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 168, 0, TAU);
  ctx.stroke();
  ctx.restore();

  for (let index = 0; index < 8; index += 1) {
    const angle = index * TAU / 8 + Math.PI / 8;
    ctx.fillStyle = 'rgba(255, 243, 213, .88)';
    ctx.beginPath();
    ctx.arc(Math.cos(angle) * 153, Math.sin(angle) * 153, 4.5, 0, TAU);
    ctx.fill();
  }

  const ray = ctx.createRadialGradient(0, 0, 0, 0, 0, 128);
  ray.addColorStop(0, 'rgba(255, 255, 244, 1)');
  ray.addColorStop(0.22, 'rgba(255, 230, 170, .95)');
  ray.addColorStop(0.56, 'rgba(255, 170, 79, .3)');
  ray.addColorStop(1, 'rgba(255, 133, 44, 0)');
  ctx.fillStyle = ray;
  ctx.beginPath();
  ctx.arc(0, 0, 128, 0, TAU);
  ctx.fill();
  for (let index = 0; index < 4; index += 1) {
    ctx.save();
    ctx.rotate(index * Math.PI / 2 + Math.PI / 4);
    const gradient = ctx.createLinearGradient(-126, 0, 126, 0);
    gradient.addColorStop(0, 'rgba(255, 182, 82, 0)');
    gradient.addColorStop(0.5, 'rgba(255, 247, 224, .95)');
    gradient.addColorStop(1, 'rgba(255, 182, 82, 0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(-126, 0);
    ctx.quadraticCurveTo(0, -11, 126, 0);
    ctx.quadraticCurveTo(0, 11, -126, 0);
    ctx.fill();
    ctx.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

function createOrnamentTexture(kind) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const center = size / 2;
  ctx.translate(center, center);
  ctx.globalCompositeOperation = 'lighter';

  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 250);
  halo.addColorStop(0, 'rgba(255, 248, 228, .5)');
  halo.addColorStop(0.15, 'rgba(255, 213, 136, .28)');
  halo.addColorStop(0.38, 'rgba(255, 148, 61, .1)');
  halo.addColorStop(0.68, 'rgba(255, 108, 31, .04)');
  halo.addColorStop(1, 'rgba(255, 100, 28, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(-center, -center, size, size);

  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(255, 176, 80, .95)';
  ctx.shadowBlur = 24;
  ctx.strokeStyle = 'rgba(255, 236, 200, .96)';
  ctx.fillStyle = 'rgba(39, 19, 9, .68)';
  ctx.lineWidth = 13;

  if (kind === 'bell') {
    ctx.beginPath();
    ctx.arc(0, -128, 27, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-22, -96);
    ctx.bezierCurveTo(-46, -62, -46, -9, -68, 36);
    ctx.bezierCurveTo(-83, 62, -111, 82, -120, 96);
    ctx.lineTo(120, 96);
    ctx.bezierCurveTo(111, 82, 83, 62, 68, 36);
    ctx.bezierCurveTo(46, -9, 46, -62, 22, -96);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, 98, 122, 17, 0, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 128, 21, 0, TAU);
    ctx.fill();
    ctx.stroke();
  } else if (kind === 'snowflake') {
    ctx.lineWidth = 12;
    for (let arm = 0; arm < 6; arm += 1) {
      ctx.save();
      ctx.rotate((arm * TAU) / 6);
      ctx.beginPath();
      ctx.moveTo(0, -30);
      ctx.lineTo(0, -168);
      for (const branchY of [-92, -130]) {
        const length = branchY === -92 ? 32 : 22;
        ctx.moveTo(0, branchY);
        ctx.lineTo(-length, branchY - length * 0.72);
        ctx.moveTo(0, branchY);
        ctx.lineTo(length, branchY - length * 0.72);
      }
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, TAU);
    ctx.fill();
    ctx.stroke();
  } else if (kind === 'candy') {
    ctx.save();
    ctx.rotate(-0.32);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 58, -18);
      ctx.lineTo(side * 136, -62);
      ctx.lineTo(side * 136, 62);
      ctx.lineTo(side * 58, 18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(0, 0, 66, 50, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, 62, 46, 0, 0, TAU);
    ctx.clip();
    ctx.lineWidth = 13;
    for (let x = -108; x <= 110; x += 38) {
      ctx.beginPath();
      ctx.moveTo(x - 52, -80);
      ctx.lineTo(x + 40, 80);
      ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
  } else if (kind === 'bow') {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 22, 20);
      ctx.bezierCurveTo(side * 54, 76, side * 62, 110, side * 100, 152);
      ctx.lineTo(side * 112, 100);
      ctx.bezierCurveTo(side * 85, 67, side * 60, 40, side * 36, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(side * 40, -108, side * 150, -110, side * 134, -2);
      ctx.bezierCurveTo(side * 124, 75, side * 46, 64, 0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

function createOrnamentTextures() {
  return {
    star: createLanternTexture(),
    bell: createOrnamentTexture('bell'),
    snowflake: createOrnamentTexture('snowflake'),
    candy: createOrnamentTexture('candy'),
    bow: createOrnamentTexture('bow'),
  };
}

function createBlessingBloomTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const center = size / 2;
  ctx.translate(center, center);

  ctx.globalCompositeOperation = 'lighter';
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 126);
  halo.addColorStop(0, 'rgba(255, 244, 208, .28)');
  halo.addColorStop(0.25, 'rgba(255, 208, 120, .12)');
  halo.addColorStop(0.6, 'rgba(255, 139, 66, .03)');
  halo.addColorStop(1, 'rgba(255, 120, 50, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(-center, -center, size, size);

  // A small four-petal wool flower, not another ornament: its petals grow
  // pale cream to gold at the tip and share the sheep's coral/orange palette.
  ctx.globalCompositeOperation = 'source-over';
  for (let petal = 0; petal < 4; petal += 1) {
    ctx.save();
    ctx.rotate(petal * TAU / 4 + Math.PI / 4);
    const petalFill = ctx.createLinearGradient(0, 0, 0, -88);
    petalFill.addColorStop(0, 'rgba(255, 252, 236, .98)');
    petalFill.addColorStop(0.5, 'rgba(255, 225, 158, .94)');
    petalFill.addColorStop(1, 'rgba(255, 145, 74, .64)');
    ctx.fillStyle = petalFill;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.bezierCurveTo(-30, -22, -44, -52, -18, -80);
    ctx.bezierCurveTo(4, -96, 32, -62, 17, -25);
    ctx.bezierCurveTo(12, -15, 7, -8, 0, -6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(82, 28, 11, .78)';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 185, 102, .55)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, -17);
    ctx.quadraticCurveTo(-4, -44, 2, -67);
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = 'rgba(255, 252, 235, .98)';
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = 'rgba(82, 28, 11, .62)';
  ctx.lineWidth = 4;
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

function createFivePointStarTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const center = size / 2;
  ctx.translate(center, center);

  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 62);
  halo.addColorStop(0, 'rgba(255, 230, 160, .46)');
  halo.addColorStop(0.38, 'rgba(255, 183, 86, .18)');
  halo.addColorStop(1, 'rgba(255, 150, 50, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(-center, -center, size, size);

  ctx.beginPath();
  for (let point = 0; point < 10; point += 1) {
    const angle = -Math.PI / 2 + point * Math.PI / 5;
    const radius = point % 2 === 0 ? 51 : 22;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (point === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  const fill = ctx.createRadialGradient(0, -6, 2, 0, 0, 52);
  fill.addColorStop(0, 'rgba(255, 250, 220, 1)');
  fill.addColorStop(0.55, 'rgba(255, 211, 115, .98)');
  fill.addColorStop(1, 'rgba(255, 137, 54, .84)');
  ctx.fillStyle = fill;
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

function createWeatherLayers(sharedUniforms) {
  const rng = mulberry32(2026122512);
  const snowCount = 420;
  const snowPositions = new Float32Array(snowCount * 3);
  const snowPhases = new Float32Array(snowCount);
  const snowSizes = new Float32Array(snowCount);
  const snowSpeeds = new Float32Array(snowCount);
  for (let index = 0; index < snowCount; index += 1) {
    snowPositions[index * 3] = (rng() - 0.5) * 24;
    snowPositions[index * 3 + 1] = 0;
    snowPositions[index * 3 + 2] = -6 + rng() * 13;
    snowPhases[index] = rng();
    snowSizes[index] = 0.018 + Math.pow(rng(), 1.5) * 0.044;
    snowSpeeds[index] = 0.42 + rng() * 0.72;
  }
  const snowGeometry = new THREE.BufferGeometry();
  snowGeometry.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
  snowGeometry.setAttribute('aPhase', new THREE.BufferAttribute(snowPhases, 1));
  snowGeometry.setAttribute('aSize', new THREE.BufferAttribute(snowSizes, 1));
  snowGeometry.setAttribute('aSpeed', new THREE.BufferAttribute(snowSpeeds, 1));
  const snowUniforms = {
    ...sharedUniforms,
    uSnowAppear: { value: 0 },
    uGold: { value: 0 },
  };
  const snowMaterial = new THREE.ShaderMaterial({
    uniforms: snowUniforms,
    vertexShader: SNOW_VERTEX_SHADER,
    fragmentShader: SNOW_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });
  const snowPoints = new THREE.Points(snowGeometry, snowMaterial);
  snowPoints.frustumCulled = false;
  snowPoints.renderOrder = 4;

  const fireflyCount = 48;
  const fireflyPositions = new Float32Array(fireflyCount * 3);
  const fireflyColors = new Float32Array(fireflyCount * 3);
  const fireflyPhases = new Float32Array(fireflyCount);
  const fireflySizes = new Float32Array(fireflyCount);
  const flyPalette = ['#ffc66d', '#ffd99a', '#ff9d4c', '#ffe9be'];
  for (let index = 0; index < fireflyCount; index += 1) {
    const angle = rng() * TAU;
    const radius = 0.8 + rng() * 4.1;
    fireflyPositions[index * 3] = Math.cos(angle) * radius;
    fireflyPositions[index * 3 + 1] = TREE_BASE + rng() * 8.9;
    fireflyPositions[index * 3 + 2] = Math.sin(angle) * radius;
    const color = new THREE.Color(flyPalette[Math.floor(rng() * flyPalette.length)]);
    const brightness = 0.6 + rng() * 0.35;
    fireflyColors[index * 3] = color.r * brightness;
    fireflyColors[index * 3 + 1] = color.g * brightness;
    fireflyColors[index * 3 + 2] = color.b * brightness;
    fireflyPhases[index] = rng();
    fireflySizes[index] = 0.042 + rng() * 0.06;
  }
  const fireflyGeometry = new THREE.BufferGeometry();
  fireflyGeometry.setAttribute('position', new THREE.BufferAttribute(fireflyPositions, 3));
  fireflyGeometry.setAttribute('aColor', new THREE.BufferAttribute(fireflyColors, 3));
  fireflyGeometry.setAttribute('aPhase', new THREE.BufferAttribute(fireflyPhases, 1));
  fireflyGeometry.setAttribute('aSize', new THREE.BufferAttribute(fireflySizes, 1));
  const fireflyUniforms = {
    ...sharedUniforms,
    uFireflyAppear: { value: 0 },
  };
  const fireflyMaterial = new THREE.ShaderMaterial({
    uniforms: fireflyUniforms,
    vertexShader: FIREFLY_VERTEX_SHADER,
    fragmentShader: FIREFLY_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
  });
  const fireflyPoints = new THREE.Points(fireflyGeometry, fireflyMaterial);
  fireflyPoints.frustumCulled = false;
  fireflyPoints.renderOrder = 7;

  return {
    snowPoints,
    snowUniforms,
    fireflyPoints,
    fireflyUniforms,
    count: snowCount + fireflyCount,
  };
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
    onLanternClick = () => {},
    onStarTripleTap = () => {},
    onDoodleStart = () => {},
    onDoodleSegment = () => {},
    timeMood = 'dusk',
  } = {}) {
    this.canvas = canvas;
    this.reducedMotion = reducedMotion;
    this.onBurst = onBurst;
    this.onFirstFrame = onFirstFrame;
    this.onIntroComplete = onIntroComplete;
    this.onLanternClick = onLanternClick;
    this.onStarTripleTap = onStarTripleTap;
    this.onDoodleStart = onDoodleStart;
    this.onDoodleSegment = onDoodleSegment;
    this.firstFrameSent = false;
    this.elapsed = 0;
    this.lastTime = 0;
    this.raf = 0;
    this.dragRotation = 0;
    this.dragStartRotation = 0;
    this.targetRotation = 0;
    this.targetZoom = 0;
    this.minZoom = -12;
    this.maxZoom = 9;
    this.currentZoom = 0;
    this.pointers = new Map();
    this.pinch = null;
    this.rotationVelocity = 0;
    this.hoveredLanternId = null;
    this.hoverTopStar = false;
    this.lastStarTapAt = 0;
    this.starTapCount = 0;
    this.lastEmptyTap = null;
    this.cardLanterns = [];
    this.lanternSignature = '';
    this.goldenSnowStart = 0;
    this.goldenSnowUntil = 0;
    this.celebrateUntil = 0;
    this.doodleMode = false;
    this.timeMood = TIME_BACKGROUNDS[timeMood] ? timeMood : 'dusk';
    this.layoutCache = { width: 1, height: 1, mobile: false };
    this.mobileSafeArea = null;
    this.compactLandscapeArea = null;
    this.introDone = reducedMotion;
    this.introCompletedAt = reducedMotion ? -10000 : 0;
    this.introRaw = reducedMotion ? 1 : 0;
    this.buildProgress = reducedMotion ? 1 : 0;
    this.sheepForm = {
      active: false,
      direction: 1,
      progress: 0,
      transitioning: false,
      startedAt: 0,
      duration: 4,
      waiters: [],
    };

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.backgroundCurrent = new THREE.Color(TIME_BACKGROUNDS[this.timeMood]);
    this.backgroundTarget = this.backgroundCurrent.clone();
    this.renderer.setClearColor(this.backgroundCurrent, 1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.scene = new THREE.Scene();
    this.scene.background = this.backgroundCurrent;
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 120);

    this.uniforms = {
      uTime: { value: 0 },
      uBuild: { value: reducedMotion ? 1 : 0 },
      uPixelScale: { value: 800 },
      uMotion: { value: reducedMotion ? 0.28 : 1 },
      uSheep: { value: 0 },
      uSheepDir: { value: 1 },
      uSheepView: { value: 0 },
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
    // The site tree has 40,090 points. The ram cloud is generated in the same
    // order (see src/lib/sheep-cloud.js), so this is a true one-to-one morph.
    const sheepCloud = buildSheepCloud();
    if (sheepCloud.count !== this.treeBatch.count) {
      throw new Error(`Sheep cloud mismatch: ${sheepCloud.count} vs ${this.treeBatch.count}`);
    }
    // The cloud was sampled from the painted reference: its soft luminance
    // already carries the fleece shading, horn bands and embroidered colours.
    // Additive points need one gentle gain so those colours keep their depth
    // instead of washing out into white. We keep it below the old procedural
    // sheep's strength so the painted fleece shading survives.
    for (const field of ['colors', 'frontColors', 'backColors']) {
      for (let index = 0; index < sheepCloud[field].length; index += 1) {
        sheepCloud[field][index] *= 1.25;
      }
    }
    this.treePoints.geometry.setAttribute(
      'aSheep',
      new THREE.BufferAttribute(sheepCloud.positions, 3),
    );
    this.treePoints.geometry.setAttribute(
      'aSheepColor',
      new THREE.BufferAttribute(sheepCloud.colors, 3),
    );
    this.treePoints.geometry.setAttribute(
      'aSheepColorFront',
      new THREE.BufferAttribute(sheepCloud.frontColors, 3),
    );
    this.treePoints.geometry.setAttribute(
      'aSheepColorBack',
      new THREE.BufferAttribute(sheepCloud.backColors, 3),
    );
    this.treePoints.geometry.setAttribute(
      'aSheepGroup',
      new THREE.BufferAttribute(sheepCloud.groups, 1),
    );
    this.treeGroup.add(this.treePoints);

    // Two interleaved pools of anchors on the wool: even slots grow a golden
    // blossom for every visitor who lit a star, odd slots hold clickable
    // greeting-card ornaments. Interleaving gives both layers an even spread
    // without ever putting a card directly on top of a blossom.
    const allAnchors = sheepCloud.anchors;
    const anchorCount = Math.floor(allAnchors.length / 3);
    this.blessingAnchors = new Float32Array(Math.ceil(anchorCount / 2) * 3);
    this.cardSheepAnchors = new Float32Array(Math.floor(anchorCount / 2) * 3);
    let blessingAnchorCount = 0;
    let cardAnchorCount = 0;
    for (let index = 0; index < anchorCount; index += 1) {
      const source = index * 3;
      const triplet = allAnchors.subarray(source, source + 3);
      if (index % 2 === 0) {
        this.blessingAnchors.set(triplet, blessingAnchorCount * 3);
        blessingAnchorCount += 1;
      } else {
        this.cardSheepAnchors.set(triplet, cardAnchorCount * 3);
        cardAnchorCount += 1;
      }
    }
    this.blessingAnchorCount = blessingAnchorCount;
    this.cardSheepAnchorCount = cardAnchorCount;
    this.blessingCount = 0;
    this.blessingBornAt = new Float32Array(this.blessingAnchorCount);
    this.blessingColors = new Float32Array(this.blessingAnchorCount * 3);
    this.blessingBaseColors = new Float32Array(this.blessingAnchorCount * 3);
    const bloomPalette = ['#ffd76c', '#ffc65a', '#ffa272', '#ff8978', '#ffe8b3', '#7cc9bc'];
    for (let index = 0; index < this.blessingAnchorCount; index += 1) {
      const color = new THREE.Color(bloomPalette[(index * 5 + 2) % bloomPalette.length]);
      this.blessingBaseColors[index * 3] = color.r;
      this.blessingBaseColors[index * 3 + 1] = color.g;
      this.blessingBaseColors[index * 3 + 2] = color.b;
    }
    this.blessingTexture = createBlessingBloomTexture();
    this.blessingGeometry = new THREE.BufferGeometry();
    this.blessingGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(this.blessingAnchors, 3),
    );
    this.blessingGeometry.setAttribute(
      'color',
      new THREE.BufferAttribute(this.blessingColors, 3),
    );
    this.blessingMaterial = new THREE.PointsMaterial({
      map: this.blessingTexture,
      size: 0.31,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      alphaTest: 0.02,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NormalBlending,
      fog: false,
    });
    this.blessingPoints = new THREE.Points(this.blessingGeometry, this.blessingMaterial);
    this.blessingPoints.visible = false;
    this.blessingPoints.frustumCulled = false;
    this.blessingPoints.renderOrder = 8;
    this.treeGroup.add(this.blessingPoints);

    this.skyBatch = new PointBatch(rng);
    addSky(this.skyBatch, rng);
    this.skyPoints = this.skyBatch.build(this.pointMaterial);
    this.scene.add(this.skyPoints);

    const weather = createWeatherLayers(this.uniforms);
    this.snowUniforms = weather.snowUniforms;
    this.fireflyUniforms = weather.fireflyUniforms;
    this.snowPoints = weather.snowPoints;
    this.fireflyPoints = weather.fireflyPoints;
    this.scene.add(this.snowPoints);
    this.world.add(this.fireflyPoints);

    this.particleCount = this.galaxyBatch.count + this.treeBatch.count + this.skyBatch.count
      + weather.count;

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

    this.rippleGeometry = new THREE.RingGeometry(0.976, 1, 180, 1);
    this.ripples = Array.from({ length: 3 }, () => {
      const material = new THREE.MeshBasicMaterial({
        color: '#ffc166',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.rippleGeometry, material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.06;
      mesh.renderOrder = -1;
      mesh.visible = false;
      this.galaxySpin.add(mesh);
      return { mesh, material, start: 0, end: 0, active: false };
    });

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
    this.ornamentTextures = createOrnamentTextures();
    this.lanternTexture = this.ornamentTextures.star;

    // From the 240th unique visitor onward, each extra blessing becomes a
    // five-point star around the ram's feet. Golden-angle placement fills the
    // ground halo evenly at any prefix count; more people = more stars.
    this.sheepStarCapacity = 600;
    const sheepStarPositions = new Float32Array(this.sheepStarCapacity * 3);
    for (let index = 0; index < this.sheepStarCapacity; index += 1) {
      const angle = index * 2.399963229728653 + 0.35;
      const radius = 1.42 + 1.03 * ((index * 0.6180339887498949) % 1);
      sheepStarPositions[index * 3] = Math.cos(angle) * radius;
      sheepStarPositions[index * 3 + 1] = TREE_BASE + 0.30 + 0.10 * Math.sin(index * 2.37);
      sheepStarPositions[index * 3 + 2] = Math.sin(angle) * radius * 0.82;
    }
    this.sheepStarTexture = createFivePointStarTexture();
    this.sheepStarGeometry = new THREE.BufferGeometry();
    this.sheepStarGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(sheepStarPositions, 3),
    );
    this.sheepStarMaterial = new THREE.PointsMaterial({
      map: this.sheepStarTexture,
      color: new THREE.Color('#ffe19a'),
      size: 0.52,
      sizeAttenuation: true,
      transparent: true,
      alphaTest: 0.02,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.sheepStarPoints = new THREE.Points(this.sheepStarGeometry, this.sheepStarMaterial);
    this.sheepStarPoints.visible = false;
    this.sheepStarPoints.frustumCulled = false;
    this.sheepStarPoints.renderOrder = 7;
    this.sheepStarGroup = new THREE.Group();
    this.sheepStarGroup.add(this.sheepStarPoints);
    this.treeGroup.add(this.sheepStarGroup);

    // The 200th visitor's blessing gets its own tiny sheep beside the big ram.
    // It shares the same 3D coordinates and side/front/back colours, so its
    // angle always matches the main sheep's angle as the cloud rotates.
    const miniStride = 11;
    const miniCount = Math.ceil(sheepCloud.count / miniStride);
    const miniPositions = new Float32Array(miniCount * 3);
    this.miniSheepColorSide = new Float32Array(miniCount * 3);
    this.miniSheepColorFront = new Float32Array(miniCount * 3);
    this.miniSheepColorBack = new Float32Array(miniCount * 3);
    this.miniSheepColors = new Float32Array(miniCount * 3);
    for (let index = 0; index < miniCount; index += 1) {
      const source = index * miniStride;
      miniPositions.set(sheepCloud.positions.subarray(source * 3, source * 3 + 3), index * 3);
      this.miniSheepColorSide.set(
        sheepCloud.colors.subarray(source * 3, source * 3 + 3),
        index * 3,
      );
      this.miniSheepColorFront.set(
        sheepCloud.frontColors.subarray(source * 3, source * 3 + 3),
        index * 3,
      );
      this.miniSheepColorBack.set(
        sheepCloud.backColors.subarray(source * 3, source * 3 + 3),
        index * 3,
      );
    }
    this.miniSheepColors.set(this.miniSheepColorSide);
    this.miniSheepGeometry = new THREE.BufferGeometry();
    this.miniSheepGeometry.setAttribute('position', new THREE.BufferAttribute(miniPositions, 3));
    this.miniSheepGeometry.setAttribute('color', new THREE.BufferAttribute(this.miniSheepColors, 3));
    this.miniSheepMaterial = new THREE.PointsMaterial({
      map: this.orbTexture,
      size: 0.09,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      alphaTest: 0.03,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.miniSheep = new THREE.Points(this.miniSheepGeometry, this.miniSheepMaterial);
    this.miniSheep.position.set(3.28, -1.2, 0.62);
    this.miniSheepBaseScale = 0.25;
    this.miniSheepBaseX = 3.28;
    this.miniSheepMobileX = 2.78;
    this.miniSheepMobileScale = 0.16;
    this.miniSheep.scale.setScalar(this.miniSheepBaseScale);
    this.miniSheep.visible = false;
    this.miniSheep.frustumCulled = false;
    this.miniSheep.renderOrder = 6;
    this.treeGroup.add(this.miniSheep);
    this.miniSheepBaseY = this.miniSheep.position.y;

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
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      const now = performance.now();
      const pointer = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        startX: event.clientX,
        startY: event.clientY,
        startTime: now,
        lastMoveTime: now,
        pointerType: event.pointerType,
        moved: false,
        fromPinch: false,
        doodle: false,
      };
      this.pointers.set(event.pointerId, pointer);
      try {
        this.canvas.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is a nice-to-have, not required for rotation.
      }
      if (this.doodleMode && this.pointers.size === 1) {
        pointer.doodle = true;
        pointer.moved = true;
        this.onDoodleStart?.(event.clientX, event.clientY);
      }
      if (this.pointers.size === 2) {
        const [first, second] = [...this.pointers.values()];
        this.pinch = {
          distance: Math.max(1, Math.hypot(first.x - second.x, first.y - second.y)),
          startZoom: this.targetZoom,
        };
        for (const pointer of this.pointers.values()) {
          pointer.fromPinch = true;
          pointer.moved = true;
        }
        this.rotationVelocity = 0;
      } else if (this.pointers.size === 1) {
        this.pinch = null;
        this.rotationVelocity = 0;
      }
      this.hoveredLanternId = null;
      this.hoverTopStar = false;
      if (this.pointers.size === 1) {
        this.canvas.style.cursor = this.doodleMode ? 'crosshair' : 'grabbing';
      }
    };
    this.boundPointerMove = (event) => {
      const pointer = this.pointers.get(event.pointerId);
      if (!pointer) {
        this.#updateHover(event.clientX, event.clientY);
        return;
      }
      const now = performance.now();
      const seconds = Math.max(0.008, (now - pointer.lastMoveTime) / 1000);
      pointer.lastMoveTime = now;
      const previousX = pointer.x;
      const previousY = pointer.y;
      const deltaX = event.clientX - pointer.x;
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      if (Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY) > 5) {
        pointer.moved = true;
      }

      if (this.pointers.size >= 2 && this.pinch) {
        const [first, second] = [...this.pointers.values()];
        const distance = Math.max(1, Math.hypot(first.x - second.x, first.y - second.y));
        const ratio = distance / this.pinch.distance;
        const zoomSpan = Math.max(this.baseCameraZ * 0.64, 5);
        this.targetZoom = clamp(
          this.pinch.startZoom + (1 - ratio) * zoomSpan,
          this.minZoom,
          this.maxZoom,
        );
        return;
      }
      if (pointer.fromPinch) return;
      if (pointer.doodle && this.pointers.size === 1) {
        this.onDoodleSegment?.(previousX, previousY, pointer.x, pointer.y);
        return;
      }

      if (this.pointers.size === 1) {
        const turn = deltaX * 0.0032;
        this.targetRotation += turn;
        const velocity = turn / seconds;
        this.rotationVelocity = clamp(this.rotationVelocity * 0.65 + velocity * 0.35, -1.5, 1.5);
      }
    };
    this.boundPointerUp = (event) => {
      const pointer = this.pointers.get(event.pointerId);
      if (!pointer) return;
      this.pointers.delete(event.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      if (this.pointers.size === 0) {
        const wasQuick = performance.now() - pointer.startTime < 380;
        if (!pointer.moved && wasQuick) this.#handleCanvasTap(event.clientX, event.clientY);
        if (!pointer.moved) this.rotationVelocity = 0;
        if (event.pointerType === 'mouse') {
          this.#updateHover(event.clientX, event.clientY);
        } else {
          this.hoveredLanternId = null;
          this.hoverTopStar = false;
          this.canvas.style.cursor = this.doodleMode ? 'crosshair' : 'grab';
        }
      }
    };
    this.boundPointerCancel = (event) => {
      this.pointers.delete(event.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      if (this.pointers.size === 0) this.rotationVelocity = 0;
    };
    this.boundPointerLeave = () => {
      if (this.pointers.size > 0) return;
      this.hoveredLanternId = null;
      this.hoverTopStar = false;
      this.canvas.style.cursor = this.doodleMode ? 'crosshair' : 'grab';
    };
    this.boundDoubleClick = (event) => {
      event.preventDefault();
      if (this.doodleMode) return;
      this.resetView();
    };
    this.boundWheel = (event) => {
      event.preventDefault();
      this.targetZoom = clamp(
        this.targetZoom + event.deltaY * 0.0075,
        this.minZoom,
        this.maxZoom,
      );
    };

    this.canvas.addEventListener('pointerdown', this.boundPointerDown);
    this.canvas.addEventListener('pointermove', this.boundPointerMove);
    this.canvas.addEventListener('pointerup', this.boundPointerUp);
    this.canvas.addEventListener('pointercancel', this.boundPointerCancel);
    this.canvas.addEventListener('pointerleave', this.boundPointerLeave);
    this.canvas.addEventListener('dblclick', this.boundDoubleClick);
    this.canvas.addEventListener('wheel', this.boundWheel, { passive: false });
  }

  #isTopStarHit(x, y) {
    if (!this.introDone) return false;
    if (this.sheepForm.active || this.sheepForm.transitioning) return false;
    const star = this.getTopStarScreenPosition();
    const radius = clamp(Math.min(window.innerWidth, window.innerHeight) * 0.055, 28, 52);
    return Math.hypot(x - star.x, y - star.y) <= radius;
  }

  #updateHover(x, y) {
    if (this.pointers.size > 0) return;
    if (this.doodleMode) {
      this.hoverTopStar = false;
      this.hoveredLanternId = null;
      this.canvas.style.cursor = 'crosshair';
      return;
    }
    const star = this.#isTopStarHit(x, y);
    const lantern = star ? null : this.findLanternAt(x, y);
    this.hoverTopStar = star;
    this.hoveredLanternId = lantern?.card.id ?? null;
    this.canvas.style.cursor = star || lantern ? 'pointer' : 'grab';
  }

  #handleCanvasTap(x, y) {
    if (!this.introDone && !this.reducedMotion) {
      this.skipIntro();
      return;
    }

    const lantern = this.findLanternAt(x, y);
    if (lantern) {
      // Let the pointerup -> click sequence finish on the canvas before the
      // modal appears, otherwise a touch tap can click a button in the fresh
      // dialog at the same screen coordinates.
      window.setTimeout(() => this.onLanternClick?.(lantern.card), 45);
      return;
    }

    if (this.#isTopStarHit(x, y)) {
      const now = performance.now();
      if (now - this.lastStarTapAt > 1700) this.starTapCount = 0;
      this.lastStarTapAt = now;
      this.starTapCount += 1;
      this.onBurst(x, y, 'star');
      if (this.starTapCount >= 3) {
        this.starTapCount = 0;
        this.celebrate();
        this.onStarTripleTap?.();
      }
      return;
    }

    const now = performance.now();
    if (
      this.lastEmptyTap
      && now - this.lastEmptyTap.time < 320
      && Math.hypot(x - this.lastEmptyTap.x, y - this.lastEmptyTap.y) < 34
    ) {
      this.lastEmptyTap = null;
      this.resetView();
      this.onBurst(x, y, 'dust');
      return;
    }
    this.lastEmptyTap = { x, y, time: now };
    this.onBurst(x, y, 'dust');
  }

  findLanternAt(x, y) {
    if (!this.introDone) return null;
    if (this.sheepForm.transitioning) return null;
    let closest = null;
    let closestDistance = Infinity;
    const hitRadius = clamp(window.innerHeight * 0.032, 20, 34);
    for (const lantern of this.cardLanterns) {
      if (!lantern.isVisible) continue;
      const distance = Math.hypot(x - lantern.screenX, y - lantern.screenY);
      if (distance <= hitRadius && distance < closestDistance) {
        closest = lantern;
        closestDistance = distance;
      }
    }
    return closest;
  }

  resetView() {
    this.targetRotation = 0;
    this.rotationVelocity = 0;
    this.targetZoom = 0;
    this.lastEmptyTap = null;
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
      this.world.position.x = 0;
      this.world.position.y = -0.36;
    }
    this.baseCameraZ = baseZ;
    this.minZoom = 4.7 - baseZ;
    this.maxZoom = Math.max(9, baseZ * 0.55);
    this.targetZoom = clamp(this.targetZoom, this.minZoom, this.maxZoom);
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
    minTopFraction = 0.28,
    maxTopFraction = 0.62,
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

  setDoodleMode(enabled) {
    const next = Boolean(enabled);
    if (next === this.doodleMode) return next;
    this.doodleMode = next;
    this.pointers.clear();
    this.pinch = null;
    this.rotationVelocity = 0;
    this.hoveredLanternId = null;
    this.hoverTopStar = false;
    this.canvas.style.cursor = next ? 'crosshair' : 'grab';
    return next;
  }

  get sheepFormActive() {
    return this.sheepForm.active;
  }

  /**
   * Toggle the particle ram. The promise resolves when the four-second morph
   * lands (or immediately when prefers-reduced-motion is on).
   */
  setSheepForm(active) {
    const next = Boolean(active);
    const state = this.sheepForm;
    if (next === state.active && !state.transitioning) return Promise.resolve(next);
    if (!this.introDone) this.skipIntro();

    state.active = next;
    state.direction = next ? 1 : -1;
    state.progress = 0;
    state.transitioning = true;
    state.startedAt = this.elapsed;
    state.duration = this.reducedMotion ? 0 : 4.0;

    this.uniforms.uSheepDir.value = state.direction;
    this.uniforms.uSheep.value = 0;
    this.hoveredLanternId = null;
    this.hoverTopStar = false;
    this.lastEmptyTap = null;
    this.rotationVelocity = 0;

    return new Promise((resolve) => {
      state.waiters.push(resolve);
      if (state.duration === 0) this.#finishSheepForm();
    });
  }

  #finishSheepForm() {
    const state = this.sheepForm;
    state.transitioning = false;
    state.progress = 1;
    this.uniforms.uSheep.value = 1;
    const waiters = state.waiters.splice(0);
    for (const resolve of waiters) resolve(state.active);
  }

  #animateBlessings(sheepPresence, time) {
    if (this.blessingCount <= 0 || sheepPresence < 0.78) {
      this.blessingPoints.visible = false;
      return;
    }
    this.blessingPoints.visible = true;
    // 1..239 are blossoms; from the 240th visitor their blessing becomes a
    // five-point star around the feet instead (see #animateBlessingGifts).
    const live = Math.min(this.blessingCount, 239, this.blessingAnchorCount);
    this.blessingGeometry.setDrawRange(0, live);
    const colors = this.blessingColors;
    const total = this.blessingAnchorCount;
    for (let index = 0; index < total; index += 1) {
      const offset = index * 3;
      if (index >= live) {
        colors[offset] = 0;
        colors[offset + 1] = 0;
        colors[offset + 2] = 0;
        continue;
      }
      // Farthest-point anchor order grows the blossom carpet from the chest
      // outward; each new visitor's bloom also pops in from its own age.
      const grow = smoothstep(
        0.79 + 0.13 * (index / total),
        0.88 + 0.10 * (index / total),
        sheepPresence,
      );
      const bornAt = this.blessingBornAt[index];
      const born = bornAt > 0 ? smoothstep(0, 700, time - bornAt) : 1;
      const twinkle = 0.72 + 0.28 * Math.sin(this.elapsed * 2.5 + index * 2.399);
      const gain = grow * born * twinkle;
      colors[offset] = this.blessingBaseColors[offset] * gain;
      colors[offset + 1] = this.blessingBaseColors[offset + 1] * gain;
      colors[offset + 2] = this.blessingBaseColors[offset + 2] * gain;
    }
    this.blessingGeometry.attributes.color.needsUpdate = true;
    this.blessingMaterial.size = 0.42 + 0.08 * Math.min(1, this.blessingCount / 180);
  }

  #animateBlessingGifts(sheepPresence) {
    const miniAppear = this.blessingCount >= 200
      ? smoothstep(0.84, 0.99, sheepPresence)
      : 0;
    this.miniSheep.visible = miniAppear > 0.01;
    if (this.miniSheep.visible) {
      const narrow = this.layoutCache.mobile || this.layoutCache.compact;
      const besideX = narrow ? this.miniSheepMobileX : this.miniSheepBaseX;
      const besideZ = 0.62;
      const angle = this.uniforms.uSheepView.value;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      // Cancel the world rotation for its *position* only: the mini stays
      // beside the main sheep at every angle while inheriting the same
      // world rotation for its shape. Looking at the main from the front now
      // also shows the mini from the front, still to its right.
      this.miniSheep.position.x = cos * besideX - sin * besideZ;
      this.miniSheep.position.z = sin * besideX + cos * besideZ;
      this.miniSheep.position.y = this.miniSheepBaseY + Math.sin(this.elapsed * 1.4) * 0.045;
      const miniScale = narrow ? this.miniSheepMobileScale : this.miniSheepBaseScale;
      this.miniSheep.scale.setScalar(miniScale * (0.84 + 0.16 * miniAppear));
      this.miniSheepMaterial.opacity = miniAppear;
      const facing = Math.sin(this.uniforms.uSheepView.value);
      const viewBlend = smoothstep(0.28, 0.92, Math.abs(facing))
        * smoothstep(0.82, 0.99, this.uniforms.uSheep.value);
      const viewColors = facing >= 0
        ? this.miniSheepColorFront
        : this.miniSheepColorBack;
      for (let index = 0; index < this.miniSheepColors.length; index += 1) {
        this.miniSheepColors[index] = this.miniSheepColorSide[index]
          + (viewColors[index] - this.miniSheepColorSide[index]) * viewBlend;
      }
      this.miniSheepGeometry.attributes.color.needsUpdate = true;
    }

    const starCount = Math.min(
      Math.max(0, this.blessingCount - 239),
      this.sheepStarCapacity,
    );
    const starAppear = starCount > 0 ? smoothstep(0.82, 0.99, sheepPresence) : 0;
    this.sheepStarPoints.visible = starAppear > 0.01;
    if (!this.sheepStarPoints.visible) return;
    this.sheepStarGeometry.setDrawRange(0, starCount);
    this.sheepStarMaterial.opacity = starAppear;
    this.sheepStarGroup.rotation.y = this.elapsed * 0.055;
    this.sheepStarGroup.position.y = Math.sin(this.elapsed * 0.65) * 0.04;
  }


  setTimeMood(mood) {
    if (!TIME_BACKGROUNDS[mood]) return;
    this.timeMood = mood;
    this.backgroundTarget.set(TIME_BACKGROUNDS[mood]);
  }

  /**
   * Each shared greeting is also a small pulsing light on the tree. The
   * position only depends on the event id, so it stays fixed on every visit.
   */
  setCardLanterns(cards = []) {
    const signature = cards
      .map((card) => `${card.id}:${card.ornament ?? 'star'}:${card.accent}`)
      .join('|');
    if (signature === this.lanternSignature) return;
    const previousIds = new Set(this.cardLanterns.map((lantern) => lantern.card.id));
    for (const lantern of this.cardLanterns) {
      this.treeGroup.remove(lantern.sprite);
      lantern.material.dispose();
    }
    this.cardLanterns = [];
    this.lanternSignature = signature;
    this.hoveredLanternId = null;

    const colors = {
      amber: '#ffc36b',
      peach: '#ffad9e',
      cream: '#fff0ca',
    };
    const now = performance.now();
    const sheepSlots = new Map();
    if (this.cardSheepAnchorCount > 0) {
      const used = new Set();
      const ordered = [...cards].sort((a, b) => String(a.id).localeCompare(String(b.id)));
      for (const card of ordered) {
        let slot = hashString(`${card.id}:sheep-slot`) % this.cardSheepAnchorCount;
        let probes = 0;
        while (used.has(slot) && probes < this.cardSheepAnchorCount) {
          slot = (slot + 1) % this.cardSheepAnchorCount;
          probes += 1;
        }
        used.add(slot);
        sheepSlots.set(card.id, slot);
      }
    }
    this.cardLanterns = cards.map((card, index) => {
      const transform = lanternTransformFor(card);
      const phase = hashString(`${card.id}:phase`) / 4294967295;
      const ornament = card.ornament ?? 'star';
      const baseScale = transform.baseScale * (ornament === 'star' ? 1 : 1.16);
      const sheepSlot = sheepSlots.get(card.id) ?? 0;
      const cardSheepPosition = new THREE.Vector3(
        this.cardSheepAnchors[sheepSlot * 3] ?? transform.x,
        this.cardSheepAnchors[sheepSlot * 3 + 1] ?? transform.y,
        (this.cardSheepAnchors[sheepSlot * 3 + 2] ?? transform.z) + 0.08,
      );
      const material = new THREE.SpriteMaterial({
        map: this.ornamentTextures[ornament] ?? this.lanternTexture,
        color: new THREE.Color(colors[card.accent] ?? colors.amber),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthTest: true,
        depthWrite: false,
        opacity: 0,
      });
      const sprite = new THREE.Sprite(material);
      sprite.position.set(transform.x, transform.y, transform.z);
      sprite.scale.setScalar(baseScale);
      sprite.visible = false;
      sprite.renderOrder = 9;
      this.treeGroup.add(sprite);
      const emit = emissionForTreePoint(transform.x, transform.y, transform.z, phase).emit;
      const isNew = !previousIds.has(card.id);
      return {
        card,
        sprite,
        material,
        baseScale,
        emit,
        phase,
        treePosition: new THREE.Vector3(transform.x, transform.y, transform.z),
        sheepPosition: cardSheepPosition,
        bornAt: this.introDone && isNew ? now + index * 28 : 0,
        screenX: 0,
        screenY: 0,
        isVisible: false,
      };
    });
  }

  /**
   * One golden wool-bloom per visitor who lit a star. More people = a denser,
   * brighter blossom carpet; the 240-anchor pool fills from the chest outward.
   */
  setBlessingCount(count = 0) {
    const next = Math.max(0, Math.floor(Number(count) || 0));
    if (next === this.blessingCount) return;
    const before = this.blessingCount;
    this.blessingCount = next;
    if (next > before) {
      const now = performance.now();
      const last = Math.min(next, this.blessingAnchorCount);
      for (let index = Math.max(0, before); index < last; index += 1) {
        this.blessingBornAt[index] = now;
      }
    } else {
      const last = Math.min(before, this.blessingAnchorCount);
      for (let index = next; index < last; index += 1) this.blessingBornAt[index] = 0;
    }
  }

  triggerGoldenSnow(duration = 8000) {
    const now = performance.now();
    this.goldenSnowStart = now;
    this.goldenSnowUntil = now + duration;
    this.celebrateUntil = Math.max(this.celebrateUntil, now + 1400);
    if (!this.reducedMotion) this.#spawnRipple(now, 0);
  }

  #spawnRipple(time, delay = 0) {
    if (this.reducedMotion) return;
    const ripple = this.ripples.find((candidate) => !candidate.active || candidate.end < time)
      ?? this.ripples[0];
    ripple.start = time + delay;
    ripple.end = ripple.start + 1550;
    ripple.active = true;
    ripple.mesh.visible = false;
    ripple.mesh.scale.setScalar(1.3);
    ripple.material.opacity = 0;
  }

  #animate(time) {
    this.raf = requestAnimationFrame((next) => this.#animate(next));
    if (!this.lastTime) this.lastTime = time;
    const delta = Math.min(0.05, (time - this.lastTime) / 1000);
    this.lastTime = time;
    const speed = this.reducedMotion ? 0.34 : 1;
    this.elapsed += delta * speed;

    const backgroundDelta = (this.backgroundCurrent.r - this.backgroundTarget.r) ** 2
      + (this.backgroundCurrent.g - this.backgroundTarget.g) ** 2
      + (this.backgroundCurrent.b - this.backgroundTarget.b) ** 2;
    if (backgroundDelta > 1e-8) {
      if (this.reducedMotion) this.backgroundCurrent.copy(this.backgroundTarget);
      else this.backgroundCurrent.lerp(this.backgroundTarget, 1 - Math.exp(-delta * 1.25));
      this.scene.background.copy(this.backgroundCurrent);
      this.renderer.setClearColor(this.backgroundCurrent, 1);
    }

    if (!this.introDone && !this.reducedMotion) {
      this.introRaw = Math.min(1, this.elapsed / INTRO_DURATION);
      this.buildProgress = introEase(this.introRaw);
      if (this.introRaw >= 1) this.#finishIntro(time);
    } else {
      this.introRaw = 1;
      this.buildProgress = 1;
    }
    this.uniforms.uBuild.value = this.buildProgress;

    if (this.sheepForm.transitioning) {
      const sheepState = this.sheepForm;
      sheepState.progress = sheepState.duration > 0
        ? clamp((this.elapsed - sheepState.startedAt) / sheepState.duration, 0, 1)
        : 1;
      this.uniforms.uSheep.value = sheepState.progress;
      if (sheepState.progress >= 1) this.#finishSheepForm();
    }
    const sheepPresence = this.sheepForm.direction > 0
      ? this.sheepForm.progress
      : 1 - this.sheepForm.progress;
    // The top-star sprite is not part of the tree point cloud, so fade it out
    // as soon as the morph leaves tree form. Card ornaments stay with the
    // particles and travel to their own blossom anchors on the sheep.
    const starArtifacts = 1 - smoothstep(0.12, 0.34, sheepPresence);
    let starCharge = 1;
    if (this.sheepForm.direction > 0 && this.sheepForm.progress > 0.0001) {
      const chargeT = this.sheepForm.progress * 4.5;
      const blink = 0.5 + 0.5 * Math.cos(chargeT * TAU * 3.7);
      starCharge += 0.55 * blink * (1 - smoothstep(0.50, 0.80, chargeT));
    }

    const celebration = time < this.celebrateUntil
      ? 1 - (this.celebrateUntil - time) / 1600
      : 0;
    const sinceIntro = time - this.introCompletedAt;
    const introFlare = this.introDone && sinceIntro >= 0 && sinceIntro < 1500
      ? Math.pow(1 - sinceIntro / 1500, 2.4)
      : 0;
    this.uniforms.uTime.value = this.reducedMotion ? 8 + this.elapsed : this.elapsed;
    this.uniforms.uMotion.value = speed;
    this.snowUniforms.uSnowAppear.value = this.reducedMotion
      ? 0.82
      : smoothstep(0.7, 3.2, this.elapsed);
    this.snowUniforms.uGold.value = this.goldenSnowUntil > time
      ? clamp(Math.min(
        (time - this.goldenSnowStart) / 300,
        (this.goldenSnowUntil - time) / 400,
      ), 0, 1)
      : 0;
    this.fireflyUniforms.uFireflyAppear.value = this.reducedMotion
      ? 0.82
      : smoothstep(1.2, 4.3, this.elapsed);

    if (this.pointers.size === 0 && Math.abs(this.rotationVelocity) > 0.002) {
      this.targetRotation += this.rotationVelocity * delta;
      this.rotationVelocity *= Math.exp(-delta * 3.2);
      if (Math.abs(this.rotationVelocity) < 0.002) this.rotationVelocity = 0;
    }

    this.dragRotation += (this.targetRotation - this.dragRotation) * Math.min(1, delta * 5.5);
    this.currentZoom += (this.targetZoom - this.currentZoom) * Math.min(1, delta * 4.5);
    const sway = this.reducedMotion ? 0 : Math.sin(this.elapsed * 0.13) * 0.022;
    this.world.rotation.y = this.dragRotation + sway;
    this.galaxySpin.rotation.y = this.elapsed * (this.reducedMotion ? 0.01 : 0.028)
      + celebration * 0.06 + introFlare * 0.025;
    this.treeGroup.rotation.y = this.reducedMotion ? 0 : Math.sin(this.elapsed * 0.2) * 0.022;
    this.uniforms.uSheepView.value = this.world.rotation.y + this.treeGroup.rotation.y;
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
    const starHoverBoost = this.hoverTopStar ? 0.2 : 0;
    this.starSprite.scale.setScalar(
      (0.3 + 0.7 * reveal) * 1.85 * starBreath + celebration * 0.35 + introFlare * 0.8 + starHoverBoost,
    );
    this.starSprite.material.opacity = clamp(
      (0.84 + 0.035 * Math.sin(this.elapsed * 1.1)) * reveal + introFlare * 0.12,
      0,
      1,
    );
    this.starHaloSprite.scale.setScalar(
      (0.3 + 0.7 * reveal) * 3.6 * (1 + 0.04 * Math.sin(this.elapsed * 0.7))
      + celebration * 0.6 + introFlare * 1.6 + starHoverBoost * 0.7,
    );
    this.starHaloSprite.material.opacity = 0.095 * reveal + celebration * 0.06 + introFlare * 0.1;
    this.starSprite.scale.multiplyScalar(starArtifacts * starCharge);
    this.starSprite.material.opacity *= starArtifacts;
    this.starHaloSprite.scale.multiplyScalar(starArtifacts * starCharge);
    this.starHaloSprite.material.opacity *= starArtifacts;
    this.galaxyGlow.material.opacity = 0.53 + 0.04 * Math.sin(this.elapsed * 0.5)
      + celebration * 0.06 + introFlare * 0.06;
    this.bloomPass.strength = (this.bloomBaseStrength + introFlare * 0.2 + celebration * 0.08)
      * (1 - 0.45 * sheepPresence);
    const blessingLevel = Math.min(1, this.blessingCount / Math.max(1, this.blessingAnchorCount));
    this.bloomPass.strength += 0.04 * blessingLevel * smoothstep(0.8, 0.98, sheepPresence);
    this.#animateBlessings(sheepPresence, time);
    this.#animateBlessingGifts(sheepPresence);

    for (const ripple of this.ripples) {
      if (!ripple.active) continue;
      if (time < ripple.start) {
        ripple.mesh.visible = false;
        continue;
      }
      const progress = clamp((time - ripple.start) / (ripple.end - ripple.start), 0, 1);
      if (progress >= 1) {
        ripple.active = false;
        ripple.mesh.visible = false;
        ripple.material.opacity = 0;
        continue;
      }
      const eased = 1 - Math.pow(1 - progress, 2.2);
      ripple.mesh.visible = true;
      ripple.mesh.scale.setScalar(1.3 + eased * 7.4);
      ripple.material.opacity = Math.pow(1 - progress, 1.9) * 0.38;
    }

    if (Math.abs(this.currentZoom - this.targetZoom) > 0.002) {
      this.camera.position.z = this.baseCameraZ + this.currentZoom;
      this.camera.lookAt(0, -0.1, 0);
    } else {
      this.camera.position.z = this.baseCameraZ + this.currentZoom;
    }
    this.camera.updateMatrixWorld(true);
    this.scene.updateMatrixWorld(true);

    // Turn every card into a breathing lantern. It lives on the tree, then
    // travels onto the wool as a clickable ornament when the sheep takes over.
    // Remember its screen position for pointer hover/tap hit-testing.
    const projected = new THREE.Vector3();
    const lanternMove = smoothstep(0.26, 0.92, sheepPresence);
    for (const lantern of this.cardLanterns) {
      const introAppear = this.introDone
        ? 1
        : smoothstep(lantern.emit, Math.min(1, lantern.emit + 0.09), this.buildProgress);
      const bornAppear = lantern.bornAt
        ? smoothstep(lantern.bornAt, lantern.bornAt + 460, time)
        : 1;
      const appear = introAppear * bornAppear;
      const hovered = lantern.card.id === this.hoveredLanternId;
      const pulse = 0.9 + 0.1 * Math.sin(this.elapsed * 2.15 + lantern.phase * TAU);
      lantern.sprite.position.lerpVectors(
        lantern.treePosition,
        lantern.sheepPosition,
        lanternMove,
      );
      lantern.sprite.position.y += Math.sin(Math.PI * lanternMove) * 0.24;
      lantern.sprite.visible = appear > 0.008;
      lantern.isVisible = appear > 0.55;
      lantern.material.opacity = clamp(
        appear * (0.9 + 0.1 * Math.sin(this.elapsed * 1.7 + lantern.phase * TAU))
          * (hovered ? 1.05 : 0.94)
          * (1 - 0.10 * lanternMove),
        0,
        1,
      );
      lantern.sprite.scale.setScalar(
        Math.max(
          0.001,
          lantern.baseScale * appear * pulse * (hovered ? 1.34 + 0.30 * lanternMove : 1)
            * (1 - 0.75 * lanternMove),
        ),
      );
      if (lantern.sprite.visible) {
        lantern.sprite.getWorldPosition(projected);
        projected.project(this.camera);
        lantern.screenX = (projected.x * 0.5 + 0.5) * window.innerWidth;
        lantern.screenY = (-projected.y * 0.5 + 0.5) * window.innerHeight;
      }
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
    if (!this.reducedMotion) {
      this.#spawnRipple(time, 0);
      this.#spawnRipple(time, 220);
    }
    this.onIntroComplete?.();
  }

  skipIntro() {
    if (this.introDone) return false;
    this.elapsed = Math.max(this.elapsed, INTRO_DURATION);
    this.#finishIntro(performance.now());
    return true;
  }

  celebrate() {
    const now = performance.now();
    this.celebrateUntil = now + 1600;
    if (!this.reducedMotion) {
      this.#spawnRipple(now, 0);
      this.#spawnRipple(now, 220);
    }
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
    this.canvas.removeEventListener('pointerleave', this.boundPointerLeave);
    this.canvas.removeEventListener('dblclick', this.boundDoubleClick);
    this.canvas.removeEventListener('wheel', this.boundWheel);
    this.pointMaterial?.dispose();
    this.snowPoints?.geometry.dispose();
    this.snowPoints?.material.dispose();
    this.fireflyPoints?.geometry.dispose();
    this.fireflyPoints?.material.dispose();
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
    Object.values(this.ornamentTextures ?? {}).forEach((texture) => texture.dispose());
    this.cardLanterns?.forEach((lantern) => lantern.material.dispose());
    this.blessingGeometry?.dispose();
    this.blessingMaterial?.dispose();
    this.blessingTexture?.dispose();
    this.sheepStarGeometry?.dispose();
    this.sheepStarMaterial?.dispose();
    this.sheepStarTexture?.dispose();
    this.miniSheepGeometry?.dispose();
    this.miniSheepMaterial?.dispose();
    this.rippleGeometry?.dispose();
    this.ripples?.forEach((ripple) => ripple.material.dispose());
    this.galaxyPoints?.geometry.dispose();
    this.treePoints?.geometry.dispose();
    this.skyPoints?.geometry.dispose();
    this.composer?.dispose?.();
    this.renderer?.dispose();
  }
}
