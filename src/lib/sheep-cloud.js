import { Color } from 'three';

/**
 * The ram's 40,090-point target cloud.
 *
 * It follows the supplied three-view sheet: a round fleece body with ivory
 * underwool, two big lacquer-red / persimmon horns with turquoise and gilded
 * bands, coral ears and cheeks, amber eyes, a small gilded bell, embroidered
 * petals on the wool, and a little pom-pom tail.
 *
 * Every point maps 1:1 to a point in the site's existing tree batch, in this
 * order. The numbers here mirror the ranges read by the morph vertex shader.
 */
export const SHEEP_GROUPS = Object.freeze({
  BODY: 0,
  HEAD: 1,
  LEGS: 2,
  EYE_L: 3,
  EYE_R: 4,
  BELL: 5,
  PETALS: 6,
  HORN: 7,
  AURA: 8,
});

export const SHEEP_COUNT = 40090;

export const SHEEP_RANGES = Object.freeze({
  body: [0, 22410],
  head: [22410, 28910],
  legs: [28910, 33910],
  eyeL: [33910, 34210],
  eyeR: [34210, 34510],
  bell: [34510, 34860],
  petals: [34860, 35760],
  aura: [35760, 37500],
  horn: [37500, 40090],
});

const TAU = Math.PI * 2;

// The tree on the site uses a different scale from the TouchDesigner study.
// These two constants place the sheep's feet on TREE_BASE (-3.05) while
// keeping the morph-height calculations in the same friendly units.
const RAW_TO_WORLD = 1.24 * 1.42;
const WORLD_Y_SHIFT = 0.3312;

function toLinear(hex) {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
}

const C = {
  red: toLinear('#E53930'),
  coral: toLinear('#FF8978'),
  orange: toLinear('#FE9048'),
  gold: toLinear('#FFD76C'),
  teal: toLinear('#3FAEA2'),
  ivory: toLinear('#FDF0E6'),
  white: toLinear('#FFF8EA'),
  eye: toLinear('#3D1B10'),
  amber: toLinear('#9E4B22'),
};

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
  return rng() + rng() + rng() + rng() - 2;
}

function unitGaussian(rng) {
  for (let tries = 0; tries < 24; tries += 1) {
    const x = gaussian(rng);
    const y = gaussian(rng);
    const z = gaussian(rng);
    const length = Math.hypot(x, y, z);
    if (length > 0.0001) return [x / length, y / length, z / length];
  }
  return [0, 1, 0];
}

function mixColor(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

function scaleColor(color, k) {
  return [color[0] * k, color[1] * k, color[2] * k];
}

function weightedPick(rng, table) {
  let total = 0;
  for (const [, weight] of table) total += weight;
  let choice = rng() * total;
  for (const [color, weight] of table) {
    choice -= weight;
    if (choice <= 0) return color.slice();
  }
  return table[0][0].slice();
}

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));

/**
 * @returns {{
 *   count: number,
 *   positions: Float32Array,
 *   colors: Float32Array,
 *   groups: Float32Array,
 *   bounds: { min: number[], max: number[] },
 * }}
 */
export function buildSheepCloud() {
  const count = SHEEP_COUNT;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const groups = new Float32Array(count);
  const rng = mulberry32(20261228);

  const put = (index, p, color, group) => {
    positions[index * 3] = p[0];
    positions[index * 3 + 1] = p[1];
    positions[index * 3 + 2] = p[2];
    colors[index * 3] = color[0];
    colors[index * 3 + 1] = color[1];
    colors[index * 3 + 2] = color[2];
    groups[index] = group;
  };

  // -----------------------------------------------------------------------
  // Wool body — a softly lumpy ellipsoid; 12% of the points sit inside it so
  // the fleece keeps volume when the cloud is seen at an angle.
  // -----------------------------------------------------------------------
  const [bodyStart, bodyEnd] = SHEEP_RANGES.body;
  for (let index = bodyStart; index < bodyEnd; index += 1) {
    const d = unitGaussian(rng);
    const [dx, dy, dz] = d;
    const lump = 1
      + 0.055 * Math.sin(7 * Math.atan2(dz, dx) + 2.3 * dy)
      + 0.035 * Math.cos(9 * dy - 1.2 * dx);
    let swell = 0.84 + 0.16 * lump;
    if (rng() < 0.12) swell *= Math.pow(rng(), 0.45);
    const p = [
      0.02 + dx * 1.34 * swell,
      -0.48 + dy * 1.17 * swell,
      dz * 0.98 * swell,
    ];
    let color = weightedPick(rng, [
      [C.ivory, 0.72],
      [C.gold, 0.19],
      [C.coral, 0.09],
    ]);
    color = mixColor(color, C.white, Math.pow(rng(), 2) * 0.28);
    color = mixColor(color, C.coral, clamp(-p[1] * 0.1, 0, 0.08));
    put(index, p, scaleColor(color, 0.56 + rng() * 0.15), SHEEP_GROUPS.BODY);
  }

  // -----------------------------------------------------------------------
  // Head, face and two small ear puffs.
  // -----------------------------------------------------------------------
  const [headStart, headEnd] = SHEEP_RANGES.head;
  for (let index = headStart; index < headEnd; index += 1) {
    const d = unitGaussian(rng);
    const [dx, dy, dz] = d;
    const lump = 1
      + 0.05 * Math.sin(8 * Math.atan2(dz, dx) + 1.6)
      + 0.035 * Math.cos(9 * dy);
    const p = [
      dx * 0.62 * (0.88 + 0.12 * lump),
      0.82 + dy * 0.64 * (0.88 + 0.12 * lump),
      0.40 + dz * 0.55 * (0.88 + 0.12 * lump),
    ];
    const face = Math.exp(-(
      (p[0] / 0.38) ** 2 + ((p[1] - 0.52) / 0.42) ** 2
    )) * (p[2] > 0.60 ? 1 : 0);
    let color = weightedPick(rng, [
      [C.ivory, 0.84],
      [C.gold, 0.16],
    ]);
    color = mixColor(color, C.coral, clamp(face * 0.30, 0, 0.32));
    // The site uses additive particles, so a dark eye on top of bright wool
    // would never read: zeroing the wool behind the eye gives the amber iris
    // a true dark socket. (The eye points themselves are emitted just in front.)
    const eyeSocket = Math.min(
      Math.hypot((p[0] + 0.245) / 0.13, (p[1] - 0.925) / 0.145),
      Math.hypot((p[0] - 0.245) / 0.13, (p[1] - 0.925) / 0.145),
    );
    if (eyeSocket < 1) color = [0, 0, 0];
    put(index, p, scaleColor(color, 0.57 + rng() * 0.12), SHEEP_GROUPS.HEAD);
  }

  // two ear puffs sit in the first 900 head slots
  for (let ear = 0; ear < 2; ear += 1) {
    const sign = ear === 0 ? -1 : 1;
    for (let j = 0; j < 450; j += 1) {
      const index = headStart + ear * 450 + j;
      const e = unitGaussian(rng);
      const p = [
        sign * 0.62 + e[0] * 0.26,
        0.76 + e[1] * 0.18,
        0.32 + e[2] * 0.17,
      ];
      let color = weightedPick(rng, [
        [C.ivory, 0.70],
        [C.coral, 0.30],
      ]);
      color = mixColor(color, C.coral, 0.15);
      put(index, p, scaleColor(color, 0.6), SHEEP_GROUPS.HEAD);
    }
  }

  // -----------------------------------------------------------------------
  // Four little legs and the chest tuft.
  // -----------------------------------------------------------------------
  const [legsStart, legsEnd] = SHEEP_RANGES.legs;
  const legSpots = [[-0.55, 0.40], [-0.55, -0.40], [0.55, 0.40], [0.55, -0.40]];
  let legIndex = legsStart;
  for (const [lx, lz] of legSpots) {
    for (let j = 0; j < 1000; j += 1) {
      const e = unitGaussian(rng);
      const p = [
        lx + e[0] * 0.28,
        -1.42 + e[1] * 0.50 - (e[1] > 0.5 ? 0.15 : 0),
        lz + e[2] * 0.27,
      ];
      let color = weightedPick(rng, [
        [C.ivory, 0.83],
        [C.gold, 0.17],
      ]);
      if (p[1] < -1.68) color = mixColor(color, C.orange, 0.5);
      put(legIndex, p, scaleColor(color, 0.57), SHEEP_GROUPS.LEGS);
      legIndex += 1;
    }
  }
  for (let j = 0; j < 1000; j += 1) {
    const e = unitGaussian(rng);
    const p = [e[0] * 0.48, 0.04 + e[1] * 0.40, 0.40 + e[2] * 0.38];
    const color = weightedPick(rng, [
      [C.ivory, 0.76],
      [C.gold, 0.15],
      [C.coral, 0.09],
    ]);
    put(legIndex, p, scaleColor(color, 0.55), SHEEP_GROUPS.LEGS);
    legIndex += 1;
  }

  // -----------------------------------------------------------------------
  // Amber eyes with a gilded catch-light. 300 points each.
  // -----------------------------------------------------------------------
  for (let side = 0; side < 2; side += 1) {
    const start = side === 0 ? SHEEP_RANGES.eyeL[0] : SHEEP_RANGES.eyeR[0];
    const center = [side === 0 ? -0.245 : 0.245, 0.925, 1.015];
    const radius = [0.084, 0.096, 0.058];
    for (let j = 0; j < 300; j += 1) {
      const e = unitGaussian(rng);
      const depth = Math.pow(rng(), 1 / 3);
      const q = [e[0] * radius[0] * depth, e[1] * radius[1] * depth, e[2] * radius[2] * depth];
      const p = [center[0] + q[0], center[1] + q[1], center[2] + q[2]];
      let color;
      if (depth < 0.52) color = C.eye.slice();
      else if (depth < 0.82) color = mixColor(C.amber, C.gold, 0.38);
      else color = mixColor(C.orange, C.gold, 0.55);
      const glint = Math.exp(-(
        ((p[0] - center[0] + 0.028) ** 2) / 0.0014
        + ((p[1] - center[1] - 0.038) ** 2) / 0.0014
      ));
      color = mixColor(color, C.gold, clamp(glint * 0.95, 0, 0.95));
      put(start + j, p, scaleColor(color, 0.95), side === 0 ? SHEEP_GROUPS.EYE_L : SHEEP_GROUPS.EYE_R);
    }
  }

  // -----------------------------------------------------------------------
  // The little gilded bell under the chin.
  // -----------------------------------------------------------------------
  const [bellStart, bellEnd] = SHEEP_RANGES.bell;
  const bellCount = bellEnd - bellStart;
  const bellDome = Math.floor(bellCount * 0.74);
  for (let j = 0; j < bellCount; j += 1) {
    let p;
    if (j < bellDome) {
      const t = rng();
      const angle = rng() * TAU;
      const yy = 0.31 - Math.pow(t, 0.8) * 0.46;
      const rr = 0.05 + 0.27 * Math.pow(clamp((0.31 - yy) / 0.46, 0, 1), 0.85);
      p = [rr * Math.cos(angle), yy, 1.00 + rr * 0.46 * Math.sin(angle)];
    } else {
      const loopAngle = rng() * TAU;
      p = [
        0.105 * Math.cos(loopAngle) + (rng() - 0.5) * 0.018,
        0.40 + 0.105 * Math.sin(loopAngle) + (rng() - 0.5) * 0.018,
        1.02 + (rng() - 0.5) * 0.04,
      ];
    }
    let color = weightedPick(rng, [
      [C.gold, 0.58],
      [C.orange, 0.24],
      [C.ivory, 0.18],
    ]);
    if (rng() < 0.04) {
      p = [(rng() - 0.5) * 0.07, -0.18 + (rng() - 0.5) * 0.08, 1.03 + (rng() - 0.5) * 0.06];
      color = C.orange.slice();
    }
    put(bellStart + j, p, scaleColor(color, 0.86), SHEEP_GROUPS.BELL);
  }

  // -----------------------------------------------------------------------
  // Embroidered teardrops: orange, vermilion, coral and turquoise on wool.
  // -----------------------------------------------------------------------
  const [petalStart, petalEnd] = SHEEP_RANGES.petals;
  const petalCount = petalEnd - petalStart;
  const petalClusters = 20;
  const petalCx = [
    -1.01, -0.82, -0.56, -0.29, 0.01, 0.29, 0.55, 0.83, 1.01, 1.06,
    -0.93, -0.66, -0.36, 0.06, 0.37, 0.64, 0.91, -0.62, 0.57, 0.06,
  ];
  const petalCy = [
    -0.86, -0.45, -0.73, -0.42, -0.75, -0.42, -0.73, -0.45, -0.86, -0.62,
    -1.11, -1.17, -1.05, -1.21, -1.06, -1.15, -1.10, -0.15, -0.16, -1.20,
  ];
  const petalPalette = [C.red, C.orange, C.teal, C.coral];
  const perPetal = Math.floor(petalCount / petalClusters);
  for (let cluster = 0; cluster < petalClusters; cluster += 1) {
    const amount = cluster === petalClusters - 1
      ? petalCount - perPetal * (petalClusters - 1)
      : perPetal;
    const cx = petalCx[cluster];
    const cy = clamp(petalCy[cluster], -0.48 - 1.17 * 0.93, -0.48 + 1.17 * 0.93);
    const angle = cluster % 2 ? 0.82 : -0.38;
    const width = 0.075 + 0.02 * (cluster % 3);
    const length = 0.17 + 0.045 * ((cluster * 3) % 4);
    for (let j = 0; j < amount; j += 1) {
      const index = petalStart + cluster * perPetal + j;
      const a = rng() * TAU;
      const rr = Math.sqrt(rng());
      const dx = Math.cos(a) * rr * width;
      const dy = Math.sin(a) * rr * length;
      const px = cx + dx * Math.cos(angle) - dy * Math.sin(angle);
      const py = cy + dx * Math.sin(angle) + dy * Math.cos(angle);
      const q = 1 - ((px - 0.02) / 1.34) ** 2 - ((py + 0.48) / 1.17) ** 2;
      const pz = Math.sqrt(Math.max(q, 0.015)) * 0.98 + 0.035;
      let color = petalPalette[cluster % petalPalette.length].slice();
      color = mixColor(color, C.white, rng() * 0.2);
      put(index, [px, py, pz], scaleColor(color, 0.74), SHEEP_GROUPS.PETALS);
    }
  }

  // -----------------------------------------------------------------------
  // Tail pom-pom and a halo of tiny festive sparks.
  // -----------------------------------------------------------------------
  const [auraStart, auraEnd] = SHEEP_RANGES.aura;
  for (let j = 0; j < 500; j += 1) {
    const e = unitGaussian(rng);
    const p = [
      1.40 + e[0] * 0.30,
      -0.30 + e[1] * 0.29,
      -0.10 + e[2] * 0.26,
    ];
    let color = weightedPick(rng, [
      [C.ivory, 0.62],
      [C.gold, 0.12],
      [C.teal, 0.10],
      [C.coral, 0.16],
    ]);
    put(auraStart + j, p, scaleColor(color, 0.58), SHEEP_GROUPS.AURA);
  }
  for (let j = 500; j < auraEnd - auraStart; j += 1) {
    const e = unitGaussian(rng);
    const swell = 1.06 + rng() * 0.22;
    const p = [
      0.02 + e[0] * 1.34 * swell,
      -0.48 + e[1] * 1.17 * swell,
      e[2] * 0.98 * swell,
    ];
    const color = weightedPick(rng, [
      [C.gold, 0.34],
      [C.ivory, 0.25],
      [C.teal, 0.20],
      [C.coral, 0.21],
    ]);
    put(auraStart + j, p, scaleColor(color, 0.52), SHEEP_GROUPS.AURA);
  }

  // -----------------------------------------------------------------------
  // Two generous ram horns. This is the most eye-catching piece of colour:
  // lacquer red, persimmon orange and coral, with gilded and turquoise bands.
  // -----------------------------------------------------------------------
  const [hornStart, hornEnd] = SHEEP_RANGES.horn;
  const hornHalf = (hornEnd - hornStart) / 2;
  const bandIndex = [0, 0, 1, 0, 2, 0, 3, 1, 0, 4, 0, 2, 1, 3, 0, 2];
  const hornPalette = [C.orange, C.red, C.coral, C.gold, C.teal];
  for (let side = 0; side < 2; side += 1) {
    const sign = side === 0 ? -1 : 1;
    const start = hornStart + side * hornHalf;
    for (let j = 0; j < hornHalf; j += 1) {
      const u = rng();
      const theta = sign * (Math.PI * 0.66 + u * TAU * 1.48);
      const r = 0.76 * Math.pow(1 - u, 0.88) + 0.14;
      const cx = sign * 0.70;
      const cy = 0.64;
      const cz = 0.20;
      const thickness = 0.045 + 0.14 * Math.pow(1 - u, 0.55);
      const angle = theta + sign * Math.PI / 2;
      const ox = Math.cos(angle) * gaussian(rng) * thickness;
      const oy = Math.sin(angle) * gaussian(rng) * thickness;
      const oz = gaussian(rng) * 0.13;
      const p = [
        cx + Math.cos(theta) * r + ox,
        cy + Math.sin(theta) * r + oy,
        cz + oz + 0.16,
      ];
      const band = bandIndex[clamp(
        Math.floor(u * bandIndex.length + gaussian(rng) * 0.23),
        0,
        bandIndex.length - 1,
      )];
      let color = hornPalette[band].slice();
      const edge = clamp(Math.hypot(ox, oy) / Math.max(thickness, 0.01), 0, 1.5);
      color = mixColor(color, C.white, clamp((edge - 0.7) * 0.22, 0, 0.25));
      put(start + j, p, scaleColor(color, 0.80), SHEEP_GROUPS.HORN);
    }
  }

  // -----------------------------------------------------------------------
  // Final scale: lift the fleece to the site's tree height, with feet on
  // TREE_BASE. The shader divides this back out before applying its morph
  // field so that the intermediate snow / wool-ball coordinates stay simple.
  // -----------------------------------------------------------------------
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] *= RAW_TO_WORLD;
    positions[i * 3 + 1] = positions[i * 3 + 1] * RAW_TO_WORLD + WORLD_Y_SHIFT;
    positions[i * 3 + 2] *= RAW_TO_WORLD;
  }

  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count; i += 1) {
    for (let axis = 0; axis < 3; axis += 1) {
      const value = positions[i * 3 + axis];
      if (value < min[axis]) min[axis] = value;
      if (value > max[axis]) max[axis] = value;
    }
  }

  return { count, positions, colors, groups, bounds: { min, max } };
}
