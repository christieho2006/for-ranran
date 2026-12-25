import qrcode from 'qrcode-generator';

const WIDTH = 1080;
const HEIGHT = 1440;
const TAU = Math.PI * 2;

const PAPER = {
  amber: {
    start: '#ffedc8',
    middle: '#ffd28b',
    end: '#eda44d',
    ink: '#43210d',
    muted: '#705034',
    accent: '#a84616',
  },
  peach: {
    start: '#fff0e5',
    middle: '#ffd1bd',
    end: '#f2ad98',
    ink: '#491e1a',
    muted: '#7e5045',
    accent: '#ad4c39',
  },
  cream: {
    start: '#fffdf5',
    middle: '#f8ead6',
    end: '#e7d0ab',
    ink: '#36291e',
    muted: '#6f5d4a',
    accent: '#956532',
  },
};

const TREE_PALETTE = [
  '#ffb75e',
  '#ff9d3f',
  '#ffd184',
  '#ff832d',
  '#ffe6b3',
  '#db5b1e',
  '#ffc66f',
];

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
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

function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function roundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function drawStar(ctx, x, y, outer, inner, fillStyle, glow = 0) {
  ctx.save();
  ctx.shadowColor = 'rgba(255, 170, 77, .95)';
  ctx.shadowBlur = glow;
  ctx.fillStyle = fillStyle;
  ctx.beginPath();
  for (let index = 0; index < 10; index += 1) {
    const radius = index % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + index * Math.PI / 5;
    const px = x + Math.cos(angle) * radius;
    const py = y + Math.sin(angle) * radius;
    if (index === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBackground(ctx, rng) {
  ctx.fillStyle = '#070403';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const warmGlow = ctx.createRadialGradient(780, 480, 30, 780, 480, 720);
  warmGlow.addColorStop(0, 'rgba(255, 117, 35, .25)');
  warmGlow.addColorStop(0.35, 'rgba(255, 120, 34, .1)');
  warmGlow.addColorStop(1, 'rgba(255, 120, 34, 0)');
  ctx.fillStyle = warmGlow;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const lowerGlow = ctx.createRadialGradient(540, 790, 30, 540, 790, 560);
  lowerGlow.addColorStop(0, 'rgba(255, 143, 53, .17)');
  lowerGlow.addColorStop(1, 'rgba(255, 143, 53, 0)');
  ctx.fillStyle = lowerGlow;
  ctx.fillRect(0, 300, WIDTH, 1000);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let index = 0; index < 250; index += 1) {
    const x = rng() * WIDTH;
    const y = rng() * HEIGHT;
    const radius = 0.6 + rng() * 1.8;
    ctx.fillStyle = rng() > 0.7
      ? `rgba(255, 199, 121, ${0.26 + rng() * 0.45})`
      : `rgba(255, 240, 213, ${0.15 + rng() * 0.46})`;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawGalaxy(ctx, centerX, centerY, rng) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(centerX, centerY);

  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 460);
  glow.addColorStop(0, 'rgba(255, 177, 86, .17)');
  glow.addColorStop(0.45, 'rgba(255, 130, 44, .06)');
  glow.addColorStop(1, 'rgba(255, 130, 44, 0)');
  ctx.scale(1, 0.26);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 460, 0, TAU);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(centerX, centerY);
  for (let index = 0; index < 560; index += 1) {
    const radius = 35 + Math.pow(rng(), 0.74) * 430;
    const arm = index % 4;
    const angle = arm * TAU / 4 + 0.3
      + (radius / 430) * TAU * 0.63
      + (rng() + rng() + rng() - 1.5) * (0.09 + radius / 430 * 0.16);
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius * 0.23 + (rng() - 0.5) * 13;
    const alpha = 0.16 + rng() * 0.5;
    ctx.fillStyle = rng() > 0.82
      ? `rgba(187, 204, 255, ${alpha})`
      : `rgba(255, ${150 + Math.floor(rng() * 80)}, ${65 + Math.floor(rng() * 90)}, ${alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, 0.8 + rng() * 1.8, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawTree(ctx, centerX, baseY, rng) {
  const height = 350;
  const radius = 235;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  for (let index = 0; index < 2150; index += 1) {
    const t = 1 - Math.sqrt(1 - rng());
    const y = baseY - t * height;
    const cone = Math.pow(Math.max(0.001, 1 - t), 0.96) * radius;
    const angle = rng() * TAU;
    const surface = 0.45 + 0.55 * Math.pow(rng(), 0.33);
    const garland = index % 3 === 0;
    let ribbonAngle = angle;
    let ribbonRadius = cone * surface;
    if (garland) {
      ribbonAngle = (index % 4) * TAU / 4 + t * TAU * 4.65
        + (rng() + rng() + rng() - 1.5) * 0.025;
      ribbonRadius = cone * (0.98 + (rng() - 0.5) * 0.025);
    }
    const x = centerX + Math.cos(ribbonAngle) * ribbonRadius;
    const projectedY = y + Math.sin(ribbonAngle) * ribbonRadius * 0.075 + (rng() - 0.5) * 4;
    ctx.globalAlpha = garland ? 0.7 + rng() * 0.3 : 0.4 + rng() * 0.4;
    ctx.fillStyle = TREE_PALETTE[Math.floor(rng() * TREE_PALETTE.length)];
    ctx.beginPath();
    ctx.arc(x, projectedY, garland ? 1.2 + rng() * 1.9 : 0.7 + rng() * 1.5, 0, TAU);
    ctx.fill();
  }

  // Make the crown unmistakable with a bright star and a warm halo.
  const starY = baseY - height - 24;
  const halo = ctx.createRadialGradient(centerX, starY, 0, centerX, starY, 130);
  halo.addColorStop(0, 'rgba(255, 251, 233, .82)');
  halo.addColorStop(0.12, 'rgba(255, 214, 140, .48)');
  halo.addColorStop(0.38, 'rgba(255, 128, 39, .15)');
  halo.addColorStop(1, 'rgba(255, 128, 39, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(centerX, starY, 130, 0, TAU);
  ctx.fill();
  drawStar(ctx, centerX, starY, 42, 15, '#ffd78b', 26);
  drawStar(ctx, centerX, starY, 34, 12, '#fff4d8', 12);
  ctx.restore();
}

function wrapCardMessage(ctx, text, maxWidth, maxHeight) {
  const minFont = 22;
  for (let fontSize = 60; fontSize >= minFont; fontSize -= 2) {
    ctx.font = `500 ${fontSize}px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif`;
    const lineHeight = Math.round(fontSize * 1.58);
    const lines = [];
    for (const paragraph of text.split('\n')) {
      if (!paragraph) {
        lines.push('');
        continue;
      }
      let line = '';
      for (const character of Array.from(paragraph)) {
        const candidate = line + character;
        if (ctx.measureText(candidate).width > maxWidth && line) {
          lines.push(line);
          line = character;
        } else {
          line = candidate;
        }
      }
      lines.push(line);
    }
    if (lines.length * lineHeight <= maxHeight) {
      return { fontSize, lineHeight, lines };
    }
  }
  return {
    fontSize: minFont,
    lineHeight: Math.round(minFont * 1.45),
    lines: Array.from(text.replace(/\n/g, ' ')).slice(0, 70).join('').match(new RegExp(`.{1,${Math.floor(maxWidth / minFont)}}`, 'g')) ?? [],
  };
}

function drawWrappedText(ctx, lines, x, y, lineHeight, color) {
  ctx.fillStyle = color;
  lines.forEach((line, index) => {
    ctx.fillText(line, x, y + index * lineHeight);
  });
}

function drawPaperCard(ctx, card, dateText) {
  const palette = PAPER[card.accent] ?? PAPER.amber;
  const x = 72;
  const y = 820;
  const width = 936;
  const height = 400;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, .5)';
  ctx.shadowBlur = 45;
  ctx.shadowOffsetY = 24;
  const paperGradient = ctx.createLinearGradient(x, y, x + width, y + height);
  paperGradient.addColorStop(0, palette.start);
  paperGradient.addColorStop(0.55, palette.middle);
  paperGradient.addColorStop(1, palette.end);
  roundedRect(ctx, x, y, width, height, 18);
  ctx.fillStyle = paperGradient;
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundedRect(ctx, x, y, width, height, 18);
  ctx.clip();

  ctx.globalAlpha = 0.55;
  const rng = mulberry32(hashString(`${card.id}:paper`));
  for (let index = 0; index < 80; index += 1) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,.28)' : 'rgba(82,34,7,.16)';
    ctx.beginPath();
    ctx.arc(x + rng() * width, y + rng() * height, rng() > 0.8 ? 1.8 : 1, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.strokeStyle = 'rgba(72, 36, 12, .19)';
  ctx.lineWidth = 2;
  roundedRect(ctx, x + 13, y + 13, width - 26, height - 26, 10);
  ctx.stroke();

  ctx.fillStyle = palette.muted;
  ctx.font = '600 19px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  ctx.fillText('T O   ·   然 然', x + 58, y + 62);

  const message = card.message || '';
  const layout = wrapCardMessage(ctx, message, width - 120, height - 160);
  ctx.textBaseline = 'top';
  drawWrappedText(ctx, layout.lines, x + 58, y + 86, layout.lineHeight, palette.ink);

  ctx.strokeStyle = `${palette.ink}2e`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x + 58, y + height - 70);
  ctx.lineTo(x + width - 58, y + height - 70);
  ctx.stroke();

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = palette.ink;
  ctx.font = '600 34px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  ctx.fillText(card.name, x + 58, y + height - 24);
  ctx.fillStyle = palette.muted;
  ctx.font = '400 20px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(dateText, x + width - 58, y + height - 25);
  ctx.textAlign = 'left';

  // A small letter seal in the corner.
  ctx.strokeStyle = `${palette.ink}55`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x + width - 65, y + 62, 34, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = `${palette.ink}3a`;
  ctx.setLineDash([3, 5]);
  ctx.beginPath();
  ctx.arc(x + width - 65, y + 62, 27, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = palette.accent;
  ctx.font = '31px "Cormorant Garamond", serif';
  ctx.textAlign = 'center';
  ctx.fillText('✦', x + width - 65, y + 73);
  ctx.textAlign = 'left';
  ctx.restore();
}

function drawQr(ctx, url, x, y, size) {
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const count = qr.getModuleCount();
  const padding = 12;
  const cell = (size - padding * 2) / count;

  ctx.save();
  roundedRect(ctx, x, y, size, size, 14);
  ctx.fillStyle = '#fff8ea';
  ctx.shadowColor = 'rgba(0, 0, 0, .35)';
  ctx.shadowBlur = 24;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#1b100a';
  for (let row = 0; row < count; row += 1) {
    for (let column = 0; column < count; column += 1) {
      if (qr.isDark(row, column)) {
        ctx.fillRect(
          x + padding + column * cell,
          y + padding + row * cell,
          Math.ceil(cell),
          Math.ceil(cell),
        );
      }
    }
  }
  ctx.restore();
}

function drawFooter(ctx, card, litCount, url) {
  ctx.save();
  ctx.fillStyle = '#e7c49b';
  ctx.font = '26px "Songti SC", "STSong", "Noto Serif SC", serif';
  ctx.fillText(`已有 ${litCount} 个椰蓉为domi点亮星星，`, 72, 1292);
  ctx.fillStyle = '#ffd591';
  ctx.font = '37px "Ma Shan Zheng", "Kaiti SC", "STKaiti", "KaiTi", serif';
  ctx.fillText('你愿意一起为然然点亮这片星空吗？', 70, 1350);

  ctx.fillStyle = '#a98b6d';
  ctx.font = '17px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('长按保存 · 把这一颗星带回星河', 72, 1403);

  drawQr(ctx, url, 842, 1250, 164);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#c4a17c';
  ctx.font = '17px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('扫码回到这片星河', 924, 1438);
  ctx.restore();
}

function drawMasthead(ctx, card) {
  ctx.save();
  ctx.fillStyle = '#ffbd6d';
  ctx.font = '34px "Cormorant Garamond", serif';
  ctx.fillText('✦', 64, 83);
  ctx.fillStyle = '#f7dfc1';
  ctx.font = '600 29px "Cormorant Garamond", "Times New Roman", serif';
  ctx.fillText('DOMI  ×  RANRAN', 110, 84);
  ctx.fillStyle = '#aa8b6d';
  ctx.font = '17px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('橙光星河  ·  2026', 68, 118);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#ad8a66';
  ctx.font = '17px "Cormorant Garamond", serif';
  ctx.fillText('STAR LETTER', 1012, 75);
  ctx.font = '600 25px "Cormorant Garamond", serif';
  ctx.fillStyle = '#ffce85';
  ctx.fillText(`No. ${card.id.slice(0, 6).toUpperCase()}`, 1012, 108);
  ctx.restore();

  ctx.save();
  const gradient = ctx.createLinearGradient(64, 150, 630, 330);
  gradient.addColorStop(0, '#fff1d5');
  gradient.addColorStop(0.37, '#ffc970');
  gradient.addColorStop(0.72, '#ffa148');
  gradient.addColorStop(1, '#ffb65c');
  ctx.fillStyle = gradient;
  ctx.font = '128px "Ma Shan Zheng", "Kaiti SC", "STKaiti", "KaiTi", serif';
  ctx.fillText('橙光星河', 58, 292);
  ctx.fillStyle = '#fff0d9';
  ctx.font = '500 42px "Songti SC", "STSong", "Noto Serif SC", serif';
  ctx.fillText('把一整片', 72, 175);
  ctx.fillText('送给然然', 150, 359);
  ctx.restore();
}

/**
 * Render a 1080×1440 shareable "star wish card" as a canvas, including a real
 * scannable QR code. The caller can convert it to an image blob or data URL.
 */
export function renderWishPoster({ card, litCount, url, dateText }) {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(hashString(`${card.id}:poster`));

  drawBackground(ctx, rng);
  drawMasthead(ctx, card);
  drawGalaxy(ctx, 540, 792, rng);
  drawTree(ctx, 540, 792, rng);
  drawPaperCard(ctx, card, dateText);
  drawFooter(ctx, card, litCount, url);

  // Slight vignette keeps the message card legible and frames the scene.
  const vignette = ctx.createRadialGradient(540, 600, 350, 540, 600, 900);
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(1, 'rgba(0, 0, 0, .31)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  return canvas;
}
