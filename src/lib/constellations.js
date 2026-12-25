const TAU = Math.PI * 2;

function normalizeToBoard(rawPoints, padding = 8) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of rawPoints) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const span = Math.max(maxX - minX, maxY - minY, 1);
  const scale = (100 - padding * 2) / span;
  const offsetX = (100 - (maxX - minX) * scale) / 2 - minX * scale;
  const offsetY = (100 - (maxY - minY) * scale) / 2 - minY * scale;
  return rawPoints.map(([x, y]) => [
    Number((x * scale + offsetX).toFixed(1)),
    Number((y * scale + offsetY).toFixed(1)),
  ]);
}

function heartPoints() {
  const raw = Array.from({ length: 10 }, (_, index) => {
    const t = (index / 10) * TAU;
    const x = 16 * Math.pow(Math.sin(t), 3);
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    return [x, y];
  });
  return normalizeToBoard(raw, 8);
}

function fivePointStar() {
  return Array.from({ length: 10 }, (_, index) => {
    const radius = index % 2 === 0 ? 43 : 19;
    const angle = -Math.PI / 2 + (index * Math.PI) / 5;
    return [
      Number((50 + Math.cos(angle) * radius).toFixed(1)),
      Number((50 + Math.sin(angle) * radius).toFixed(1)),
    ];
  });
}

export const CONSTELLATIONS = [
  {
    id: 'heart',
    name: '心形',
    closed: true,
    nodes: heartPoints(),
    blessings: [
      '心之所向，皆有回响。',
      '愿你的每一份真心，都被温柔接住。',
      '今晚的星星，替我把喜欢说给你听。',
    ],
  },
  {
    id: 'tree',
    name: '圣诞树',
    closed: true,
    nodes: [
      [50, 3], [65, 27], [57, 29], [71, 52], [62, 54], [78, 78], [56, 78],
      [56, 91], [44, 91], [44, 78], [22, 78], [38, 54], [29, 52], [43, 29], [35, 27],
    ],
    blessings: [
      '愿你的日子，像这棵树一样，一层一层亮起来。',
      '向下扎根，向上发光。',
      '愿你守着小小的愿望，也拥有整片星河。',
    ],
  },
  {
    id: 'star',
    name: '五角星',
    closed: true,
    nodes: fivePointStar(),
    blessings: [
      '愿你无论走到哪里，都有人为你亮着一颗星。',
      '你本身就是一颗很亮的星。',
      '愿所有好运，都绕着你转。',
    ],
  },
];

export function getConstellation(id) {
  return CONSTELLATIONS.find((shape) => shape.id === id) ?? CONSTELLATIONS[0];
}

export function pickConstellationBlessing(shape, random = Math.random) {
  const list = shape?.blessings ?? [];
  if (list.length === 0) return '';
  return list[Math.min(list.length - 1, Math.floor(random() * list.length))];
}

export function constellationLinePoints(shape, progress, includeClosing = false) {
  const count = Math.max(0, Math.min(shape.nodes.length, progress));
  const points = shape.nodes.slice(0, count);
  if (includeClosing && count === shape.nodes.length && shape.closed) {
    points.push(shape.nodes[0]);
  }
  return points.map(([x, y]) => `${x},${y}`).join(' ');
}

