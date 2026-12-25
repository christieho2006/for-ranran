import qrcode from 'qrcode-generator';
import villageUrl from '../assets/wish-posters/christmas-village.jpg';
import sheepUrl from '../assets/wish-posters/lucky-sheep.jpg';

const WIDTH = 1080;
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

export const POSTER_TEMPLATES = {
  village: {
    id: 'village',
    name: '雪夜小屋',
    imageUrl: villageUrl,
    cardTop: 350,
    qrTop: 786,
  },
  sheep: {
    id: 'sheep',
    name: '福气小羊',
    imageUrl: sheepUrl,
    cardTop: 188,
    qrTop: 624,
  },
};

const imageCache = new Map();

function loadImage(src) {
  if (!imageCache.has(src)) {
    const promise = new Promise((resolve, reject) => {
      const image = new Image();
      image.decoding = 'async';
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('wish poster template failed to load'));
      image.src = src;
    });
    promise.catch(() => imageCache.delete(src));
    imageCache.set(src, promise);
  }
  return imageCache.get(src);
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

function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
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
    lines: Array.from(text.replace(/\n/g, ' ')).slice(0, 70).join('')
      .match(new RegExp(`.{1,${Math.floor(maxWidth / minFont)}}`, 'g')) ?? [],
  };
}

function drawWrappedText(ctx, lines, x, y, lineHeight, color) {
  ctx.fillStyle = color;
  lines.forEach((line, index) => {
    ctx.fillText(line, x, y + index * lineHeight);
  });
}

function drawPaperCard(ctx, card, dateText, { x, y, width, height }) {
  const palette = PAPER[card.accent] ?? PAPER.amber;

  ctx.save();
  ctx.shadowColor = 'rgba(45, 10, 3, .42)';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 16;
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

  ctx.globalAlpha = 0.5;
  const rng = mulberry32(hashString(`${card.id}:paper`));
  for (let index = 0; index < 70; index += 1) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,.28)' : 'rgba(82,34,7,.16)';
    ctx.beginPath();
    ctx.arc(x + rng() * width, y + rng() * height, rng() > 0.8 ? 1.8 : 1, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.strokeStyle = 'rgba(255, 249, 232, .62)';
  ctx.lineWidth = 2.5;
  roundedRect(ctx, x + 12, y + 12, width - 24, height - 24, 10);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(72, 36, 12, .16)';
  ctx.lineWidth = 1.5;
  roundedRect(ctx, x + 18, y + 18, width - 36, height - 36, 8);
  ctx.stroke();

  ctx.fillStyle = palette.muted;
  ctx.textBaseline = 'alphabetic';
  ctx.font = '600 19px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  ctx.fillText('T O   ·   然 然', x + 50, y + 57);

  const message = card.message || '';
  const layout = wrapCardMessage(ctx, message, width - 104, height - 150);
  ctx.textBaseline = 'top';
  drawWrappedText(ctx, layout.lines, x + 50, y + 80, layout.lineHeight, palette.ink);

  ctx.strokeStyle = `${palette.ink}2e`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x + 50, y + height - 65);
  ctx.lineTo(x + width - 50, y + height - 65);
  ctx.stroke();

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = palette.ink;
  ctx.font = '600 33px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  ctx.fillText(card.name, x + 50, y + height - 23);
  ctx.fillStyle = palette.muted;
  ctx.font = '400 19px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(dateText, x + width - 50, y + height - 24);
  ctx.textAlign = 'left';

  // A small letter seal in the corner.
  ctx.strokeStyle = `${palette.ink}55`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x + width - 67, y + 57, 31, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = `${palette.ink}3a`;
  ctx.setLineDash([3, 5]);
  ctx.beginPath();
  ctx.arc(x + width - 67, y + 57, 24, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = palette.accent;
  ctx.font = '28px "Cormorant Garamond", serif';
  ctx.textAlign = 'center';
  ctx.fillText('✦', x + width - 67, y + 67);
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
  ctx.shadowColor = 'rgba(45, 10, 3, .35)';
  ctx.shadowBlur = 20;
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

function drawMasthead(ctx, card) {
  ctx.save();
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(255, 226, 173, .85)';
  ctx.font = '600 22px "Cormorant Garamond", "Times New Roman", serif';
  ctx.fillText('FOR RANRAN · 2026', 1008, 92);
  ctx.fillStyle = 'rgba(255, 221, 165, .62)';
  ctx.font = '15px "Cormorant Garamond", "Times New Roman", serif';
  ctx.fillText(`STAR LETTER  ·  NO. ${card.id.slice(0, 6).toUpperCase()}`, 1008, 120);
  ctx.restore();
}

function drawLitCount(ctx, litCount, x, y) {
  const lead = '已有 ';
  const suffix = ' 个椰蓉为 domi 点亮星星';
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = '500 24px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  ctx.fillStyle = '#f5d5a7';
  ctx.fillText(lead, x, y);
  let cursor = x + ctx.measureText(lead).width;
  ctx.font = '600 50px "Cormorant Garamond", "Times New Roman", serif';
  ctx.fillStyle = '#fff0c5';
  const countText = String(litCount);
  ctx.fillText(countText, cursor, y);
  cursor += ctx.measureText(countText).width;
  ctx.font = '500 24px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  ctx.fillStyle = '#f5d5a7';
  ctx.fillText(suffix, cursor, y);
  ctx.fillStyle = 'rgba(255, 232, 198, .92)';
  ctx.font = '500 25px "Songti SC", "STSong", "Noto Serif SC", serif';
  ctx.fillText('你愿意一起为然然点亮这片星空吗？', x, y + 45);
  ctx.restore();
}

function drawQrLabel(ctx, x, y, width) {
  ctx.save();
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(255, 229, 187, .82)';
  ctx.font = '17px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  ctx.fillText('扫码回到这片星河', x + width, y);
  ctx.restore();
}

/**
 * Turn a greeting into one of two supplied red-and-gold poster templates.
 * Both versions carry the greeting, date, lit count, and a real scannable QR.
 */
export async function renderWishPoster({
  card,
  litCount,
  url,
  dateText,
  template = 'village',
}) {
  const chosen = POSTER_TEMPLATES[template] ?? POSTER_TEMPLATES.village;
  const image = await loadImage(chosen.imageUrl);
  const width = WIDTH;
  const height = Math.round((WIDTH * image.naturalHeight) / image.naturalWidth);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, width, height);

  drawMasthead(ctx, card);

  const cardWidth = 840;
  const cardHeight = 390;
  const cardX = (width - cardWidth) / 2;
  drawPaperCard(ctx, card, dateText, {
    x: cardX,
    y: chosen.cardTop,
    width: cardWidth,
    height: cardHeight,
  });

  const qrSize = 170;
  const qrX = width - 112 - qrSize;
  const qrY = chosen.qrTop;
  drawQrLabel(ctx, qrX, qrY - 14, qrSize);
  drawQr(ctx, url, qrX, qrY, qrSize);
  drawLitCount(ctx, litCount, cardX, qrY + 54);
  return canvas;
}
