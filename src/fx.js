const TAU = Math.PI * 2;

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function easeOutCubic(value) {
  return 1 - Math.pow(1 - clamp(value, 0, 1), 3);
}

function easeInOutCubic(value) {
  const t = clamp(value, 0, 1);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function smoothstepLocal(edge0, edge1, value) {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function hexToRgb(color) {
  const hex = color.replace('#', '');
  const normalized = hex.length === 3 ? hex.split('').map((part) => part + part).join('') : hex;
  const number = Number.parseInt(normalized, 16);
  return [(number >> 16) & 255, (number >> 8) & 255, number & 255];
}

function drawCrossStar(ctx, x, y, size, alpha, color) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - size, y);
  ctx.lineTo(x + size, y);
  ctx.moveTo(x, y - size);
  ctx.lineTo(x, y + size);
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.6, size * 0.28), 0, TAU);
  ctx.fill();
  ctx.restore();
}

/**
 * A thin 2D layer above the WebGL scene: occasional shooting stars, the dust
 * released by a tap, and the little celebration after a wish is delivered.
 */
export class StarFx {
  constructor(canvas, { reducedMotion = false } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.reducedMotion = reducedMotion;
    this.dust = [];
    this.shooters = [];
    this.firework = null;
    this.deliveries = [];
    this.heartBursts = [];
    this.starRain = [];
    this.doodles = [];
    this.glowCache = new Map();
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.raf = 0;
    this.lastTime = 0;
    this.nextShooterAt = performance.now() + 4200;
    this.running = false;

    this.boundResize = () => this.resize();
    window.addEventListener('resize', this.boundResize);
    this.resize();
  }

  resize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.raf = requestAnimationFrame((time) => this.#animate(time));
  }

  #spawnShooter(direction = Math.random() > 0.5 ? 1 : -1) {
    const startX = direction > 0
      ? randomBetween(this.width * 0.04, this.width * 0.58)
      : randomBetween(this.width * 0.38, this.width * 0.96);
    const startY = randomBetween(this.height * 0.04, this.height * 0.28);
    const speed = randomBetween(560, 850);
    const angle = randomBetween(0.2, 0.44);
    this.shooters.push({
      x: startX,
      y: startY,
      vx: Math.cos(angle) * speed * direction,
      vy: Math.sin(angle) * speed,
      age: 0,
      life: randomBetween(0.82, 1.2),
      length: randomBetween(110, 210),
      width: randomBetween(1.1, 2.2),
    });
  }

  burst(x, y, options = {}) {
    const {
      count = 26,
      power = 1,
      star = false,
      colors = ['#ffd999', '#ffb75c', '#ffecc8', '#ff8a36'],
    } = options;
    const amount = Math.round(count * (this.reducedMotion ? 0.45 : 1));
    for (let index = 0; index < amount; index += 1) {
      const angle = randomBetween(0, TAU);
      const speed = randomBetween(35, 195) * power;
      const life = randomBetween(0.55, 1.4) * (star ? 1.25 : 1);
      this.dust.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 22,
        gravity: randomBetween(12, 45),
        drag: randomBetween(1.4, 2.7),
        age: 0,
        life,
        size: randomBetween(0.65, star ? 2.8 : 1.9) * power,
        color: colors[Math.floor(Math.random() * colors.length)],
        star: Math.random() > 0.76,
      });
    }
    if (this.dust.length > 520) this.dust.splice(0, this.dust.length - 520);
  }

  /** A wide, slow-moving curtain of star dust for domi's gift. */
  giftRain(count = 680) {
    const amount = Math.round(count * (this.reducedMotion ? 0.45 : 1));
    const colors = ['#ffe5ad', '#ffc571', '#ffb055', '#fff2d6', '#ffd38d'];
    for (let index = 0; index < amount; index += 1) {
      this.starRain.push({
        x: randomBetween(0, this.width),
        y: randomBetween(-this.height * 0.45, this.height * 0.18),
        vx: randomBetween(-24, 24),
        vy: randomBetween(95, 255),
        gravity: randomBetween(8, 32),
        drag: randomBetween(0.1, 0.36),
        age: 0,
        life: randomBetween(3.2, 5.8),
        size: randomBetween(1.15, 3.0),
        phase: randomBetween(0, TAU),
        color: colors[Math.floor(Math.random() * colors.length)],
        star: Math.random() > 0.64,
      });
    }
    if (this.starRain.length > 950) {
      this.starRain.splice(0, this.starRain.length - 950);
    }
  }

  /** Send a dense, left-sweeping shower of shooting stars in quick succession. */
  meteorShower(count = 26) {
    const amount = Math.max(4, Math.round(count * (this.reducedMotion ? 0.45 : 1)));
    for (let index = 0; index < amount; index += 1) {
      const delay = 20 + index * randomBetween(20, 42);
      window.setTimeout(() => {
        if (this.running) this.#spawnShooter(-1);
      }, delay);
    }
  }

  /** Add shimmering ink to the doodle layer along a pointer segment. */
  doodleSegment(x1, y1, x2, y2) {
    const distance = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.max(1, Math.min(120, Math.ceil(distance / 5)));
    const colors = ['#ffe6b0', '#ffc775', '#fff4dc', '#ffb35b', '#ffd89b'];
    for (let index = 0; index < steps; index += 1) {
      const t = index / steps;
      const x = x1 + (x2 - x1) * t + randomBetween(-1.1, 1.1);
      const y = y1 + (y2 - y1) * t + randomBetween(-1.1, 1.1);
      this.doodles.push({
        x,
        y,
        vx: randomBetween(-9, 9),
        vy: randomBetween(-11, 7),
        gravity: randomBetween(1.5, 5),
        drag: randomBetween(0.12, 0.34),
        age: 0,
        life: randomBetween(4.2, 7.4),
        size: randomBetween(0.9, 2.0),
        phase: randomBetween(0, TAU),
        color: colors[Math.floor(Math.random() * colors.length)],
        star: Math.random() > 0.78,
      });
      if (index % 4 === 0) {
        this.doodles.push({
          x: x + randomBetween(-3, 3),
          y: y + randomBetween(-3, 3),
          vx: randomBetween(-16, 16),
          vy: randomBetween(-20, 4),
          gravity: randomBetween(4, 13),
          drag: randomBetween(0.2, 0.4),
          age: 0,
          life: randomBetween(2.8, 5.4),
          size: randomBetween(0.55, 1.2),
          phase: randomBetween(0, TAU),
          color: colors[Math.floor(Math.random() * colors.length)],
          star: true,
        });
      }
    }
    if (this.doodles.length > 1800) {
      this.doodles.splice(0, this.doodles.length - 1800);
    }
  }

  clearDoodles() {
    this.doodles.length = 0;
  }

  celebrate(x, y) {
    this.burst(x, y, { count: 74, power: 1.45, star: true });
    this.burst(x, y, {
      count: 22,
      power: 2.15,
      colors: ['#fff4d8', '#ffd388'],
    });
    window.setTimeout(() => {
      this.burst(x + randomBetween(-44, 44), y + randomBetween(-18, 42), {
        count: 22,
        power: 0.9,
      });
    }, 260);
  }

  #glow(color) {
    const cached = this.glowCache.get(color);
    if (cached) return cached;
    const canvas = document.createElement('canvas');
    canvas.width = 48;
    canvas.height = 48;
    const ctx = canvas.getContext('2d');
    const [red, green, blue] = hexToRgb(color);
    const gradient = ctx.createRadialGradient(24, 24, 0, 24, 24, 24);
    gradient.addColorStop(0, 'rgba(255, 255, 255, .98)');
    gradient.addColorStop(0.18, `rgba(${red}, ${green}, ${blue}, .98)`);
    gradient.addColorStop(0.45, `rgba(${red}, ${green}, ${blue}, .48)`);
    gradient.addColorStop(1, `rgba(${red}, ${green}, ${blue}, 0)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 48, 48);
    this.glowCache.set(color, canvas);
    return canvas;
  }

  #drawGlow(ctx, x, y, radius, alpha, color) {
    if (alpha <= 0.01 || radius <= 0) return;
    const previous = ctx.globalAlpha;
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.drawImage(this.#glow(color), x - radius, y - radius, radius * 2, radius * 2);
    ctx.globalAlpha = previous;
  }

  /**
   * Turn a short wish into a shimmering particle sentence: the lights gather
   * into a small bright knot, burst into readable text, hold, then dissolve.
   */
  textFirework(message) {
    const fullText = Array.from(String(message ?? '').replace(/\s+/g, ' ').trim());
    const snippet = fullText.slice(0, 18);
    if (snippet.length === 0) return;
    const lines = snippet.length > 8
      ? [
        snippet.slice(0, Math.ceil(snippet.length / 2)).join(''),
        `${snippet.slice(Math.ceil(snippet.length / 2)).join('')}${fullText.length > 18 ? '…' : ''}`,
      ]
      : [`${snippet.join('')}${fullText.length > 18 ? '…' : ''}`];
    const offscreen = document.createElement('canvas');
    offscreen.width = 1200;
    offscreen.height = 520;
    const ctx = offscreen.getContext('2d', { willReadFrequently: true });
    const fontFor = (size) => `600 ${size}px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif`;
    let fontSize = lines.length === 1 ? 170 : 132;
    ctx.font = fontFor(fontSize);
    const measured = Math.max(...lines.map((line) => ctx.measureText(line).width));
    if (measured > 1080) fontSize = Math.max(62, Math.floor(fontSize * 1080 / measured));
    ctx.font = fontFor(fontSize);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    const lineHeight = Math.round(fontSize * 1.08);
    const firstLineY = 260 - ((lines.length - 1) * lineHeight) / 2;
    lines.forEach((line, index) => ctx.fillText(line, 600, firstLineY + index * lineHeight));

    const pixels = ctx.getImageData(0, 0, 1200, 520).data;
    const points = [];
    let minX = 1200;
    let maxX = 0;
    let minY = 520;
    let maxY = 0;
    const step = 4;
    for (let y = 0; y < 520; y += step) {
      for (let x = 0; x < 1200; x += step) {
        if (pixels[(y * 1200 + x) * 4 + 3] > 100) {
          points.push([x, y]);
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
          minY = Math.min(minY, y);
          maxY = Math.max(maxY, y);
        }
      }
    }
    if (points.length === 0) return;

    const sampled = points.length > 1040
      ? Array.from({ length: 1040 }, (_, index) => points[Math.floor(index * points.length / 1040)])
      : points;
    const narrow = this.width < 600;
    const compactLandscape = this.width > this.height && this.width < 900;
    const centerX = narrow ? this.width * 0.5 : this.width * (compactLandscape ? 0.7 : 0.68);
    const centerY = narrow ? this.height * 0.44 : this.height * (compactLandscape ? 0.25 : 0.26);
    const maxWidth = narrow ? this.width * 0.88 : this.width * (compactLandscape ? 0.46 : 0.52);
    const maxHeight = narrow ? this.height * 0.19 : this.height * 0.26;
    const boundsWidth = Math.max(1, maxX - minX + step);
    const boundsHeight = Math.max(1, maxY - minY + step);
    const scale = Math.min(maxWidth / boundsWidth, maxHeight / boundsHeight, narrow ? 1 : 1.15);
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;
    const palette = ['#ffe8b5', '#ffc572', '#ffb253', '#fff4db', '#ffd287'];
    const particles = sampled.map(([px, py], index) => {
      const angle = Math.random() * TAU;
      const radius = 8 + Math.random() * 58;
      return {
        tx: centerX + (px - midX) * scale,
        ty: centerY + (py - midY) * scale,
        sx: centerX + Math.cos(angle) * radius,
        sy: centerY + Math.sin(angle) * radius * 0.58,
        size: (2.2 + Math.random() * 1.9) * Math.max(0.78, Math.min(1.15, scale)),
        color: palette[index % palette.length],
        phase: Math.random() * TAU,
        driftX: (Math.random() - 0.5) * 180,
        driftY: -45 + Math.random() * 105,
        star: index % 9 === 0,
      };
    });

    this.firework = {
      age: 0,
      boomTime: this.reducedMotion ? 0.001 : 0.34,
      formTime: this.reducedMotion ? 0.001 : 0.56,
      holdEnd: this.reducedMotion ? 2.6 : 2.85,
      life: this.reducedMotion ? 3.1 : 4.15,
      centerX,
      centerY,
      shadeRadius: Math.max(220, maxWidth * 0.58),
      particles,
      boomed: false,
    };
    this.burst(centerX, centerY, { count: 9, power: 0.75, star: true });
  }

  /**
   * A shooting star carries the request across the sky and lands at the tree's
   * tip. The returned promise resolves at the moment the card should be shown.
   */
  deliverStar(targetX, targetY, { duration = 1050 } = {}) {
    return new Promise((resolve) => {
      this.deliveries.push({
        sx: this.width * (0.82 + Math.random() * 0.07),
        sy: this.height * 0.045,
        cx: targetX + this.width * 0.075,
        cy: this.height * 0.105,
        tx: targetX,
        ty: targetY,
        age: 0,
        life: duration / 1000,
        onArrive: resolve,
      });
    });
  }

  heartBurst(x, y) {
    const scale = Math.min(
      this.width * (this.width < 600 ? 0.0155 : 0.0075),
      this.height * 0.007,
    );
    const palette = ['#ffd58c', '#ffaf76', '#ff9085', '#fff1d0'];
    const particles = [];
    const total = 176;
    for (let index = 0; index < total; index += 1) {
      const isInside = index >= total * 0.7;
      const theta = isInside ? Math.random() * TAU : (index / (total * 0.7)) * TAU;
      const insideScale = isInside ? Math.sqrt(Math.random()) * 0.82 : 1;
      const hx = 16 * Math.pow(Math.sin(theta), 3) * insideScale;
      const hy = -(13 * Math.cos(theta) - 5 * Math.cos(2 * theta) - 2 * Math.cos(3 * theta) - Math.cos(4 * theta)) * insideScale;
      const angle = Math.random() * TAU;
      particles.push({
        tx: x + hx * scale + (Math.random() - 0.5) * 3,
        ty: y + hy * scale + (Math.random() - 0.5) * 3,
        sx: x + Math.cos(angle) * (8 + Math.random() * 18),
        sy: y + Math.sin(angle) * (8 + Math.random() * 12),
        delay: Math.random() * 0.22,
        size: 1.3 + Math.random() * 1.8,
        color: palette[index % palette.length],
        phase: Math.random() * TAU,
        star: index % 7 === 0,
      });
    }
    this.heartBursts.push({ age: 0, life: 3.35, particles, x, y });
  }

  #animate(time) {
    if (!this.running) return;
    this.raf = requestAnimationFrame((next) => this.#animate(next));
    const delta = Math.min(0.05, (time - this.lastTime) / 1000);
    this.lastTime = time;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    if (!this.reducedMotion && time > this.nextShooterAt && this.shooters.length < 2) {
      this.#spawnShooter();
      this.nextShooterAt = time + randomBetween(4400, 8800);
    }

    // Dust particles: a small bloom-free glow made of layered circles.
    for (let index = this.dust.length - 1; index >= 0; index -= 1) {
      const particle = this.dust[index];
      particle.age += delta;
      if (particle.age >= particle.life) {
        this.dust.splice(index, 1);
        continue;
      }
      particle.vx *= Math.max(0, 1 - particle.drag * delta);
      particle.vy = particle.vy * Math.max(0, 1 - particle.drag * delta) + particle.gravity * delta;
      particle.x += particle.vx * delta;
      particle.y += particle.vy * delta;
      const progress = particle.age / particle.life;
      const alpha = Math.pow(1 - progress, 1.6);
      const size = particle.size * (0.6 + (1 - progress) * 0.6);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (particle.star) {
        drawCrossStar(ctx, particle.x, particle.y, size * 3.4, alpha, particle.color);
      } else {
        const glow = ctx.createRadialGradient(
          particle.x,
          particle.y,
          0,
          particle.x,
          particle.y,
          size * 3,
        );
        glow.addColorStop(0, particle.color);
        glow.addColorStop(0.32, `${particle.color}99`);
        glow.addColorStop(1, `${particle.color}00`);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, size * 3, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    // Gift stardust rain: long-lived warm sparks falling across the screen.
    for (let index = this.starRain.length - 1; index >= 0; index -= 1) {
      const particle = this.starRain[index];
      particle.age += delta;
      if (particle.age >= particle.life) {
        this.starRain.splice(index, 1);
        continue;
      }
      particle.vx *= Math.max(0, 1 - particle.drag * delta);
      particle.vy += particle.gravity * delta;
      particle.x += particle.vx * delta;
      particle.y += particle.vy * delta;
      const progress = particle.age / particle.life;
      const alpha = Math.sin(Math.min(1, progress * 5) * Math.PI / 2)
        * Math.pow(1 - progress, 1.3)
        * (0.76 + 0.24 * Math.sin(particle.age * 4.2 + particle.phase));
      if (alpha <= 0.01) continue;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const trailLength = particle.size * 9 + 8;
      ctx.globalAlpha = alpha * 0.32;
      ctx.strokeStyle = particle.color;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(particle.x, particle.y - trailLength);
      ctx.lineTo(particle.x, particle.y);
      ctx.stroke();
      if (particle.star) {
        drawCrossStar(ctx, particle.x, particle.y, particle.size * 2.5, alpha, particle.color);
      } else {
        this.#drawGlow(ctx, particle.x, particle.y, particle.size * 1.75, alpha, particle.color);
      }
      ctx.restore();
    }

    // Star-dust doodles slowly drift upward as the ink fades away.
    for (let index = this.doodles.length - 1; index >= 0; index -= 1) {
      const dust = this.doodles[index];
      dust.age += delta;
      if (dust.age >= dust.life) {
        this.doodles.splice(index, 1);
        continue;
      }
      dust.vx *= Math.max(0, 1 - dust.drag * delta);
      dust.vy += dust.gravity * delta;
      dust.x += dust.vx * delta;
      dust.y += dust.vy * delta;
      const progress = dust.age / dust.life;
      const alpha = Math.pow(1 - progress, 1.25)
        * (0.74 + 0.26 * Math.sin(dust.age * 3.8 + dust.phase));
      if (alpha <= 0.01) continue;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (dust.star) {
        drawCrossStar(ctx, dust.x, dust.y, dust.size * 2.2, alpha, dust.color);
      } else {
        this.#drawGlow(ctx, dust.x, dust.y, dust.size * 1.65, alpha, dust.color);
      }
      ctx.restore();
    }

    // Shooting stars are drawn as soft, tapered gradients.
    for (let index = this.shooters.length - 1; index >= 0; index -= 1) {
      const shooter = this.shooters[index];
      shooter.age += delta;
      if (shooter.age >= shooter.life) {
        this.shooters.splice(index, 1);
        continue;
      }
      const progress = shooter.age / shooter.life;
      const speedFactor = 1 - Math.pow(progress, 2.4);
      const travel = Math.hypot(shooter.vx, shooter.vy);
      const tailX = shooter.x - (shooter.vx / travel) * shooter.length * Math.min(1, progress * 3);
      const tailY = shooter.y - (shooter.vy / travel) * shooter.length * Math.min(1, progress * 3);
      const headX = shooter.x;
      const headY = shooter.y;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.sin(Math.min(1, progress * 1.3) * Math.PI) * 0.9;
      const gradient = ctx.createLinearGradient(tailX, tailY, headX, headY);
      gradient.addColorStop(0, 'rgba(255, 165, 77, 0)');
      gradient.addColorStop(0.47, 'rgba(255, 184, 94, .25)');
      gradient.addColorStop(0.9, 'rgba(255, 231, 190, .95)');
      gradient.addColorStop(1, 'rgba(255, 250, 238, 1)');
      ctx.strokeStyle = gradient;
      ctx.lineWidth = shooter.width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(headX, headY);
      ctx.stroke();
      drawCrossStar(ctx, headX, headY, 5.2 * speedFactor + 1.4, 0.9, '#fff3d8');
      ctx.restore();

      shooter.x += shooter.vx * delta;
      shooter.y += shooter.vy * delta;
    }

    // Text fireworks: a compact glowing knot pops into a sparkling sentence,
    // which then loses its shape again and drifts away.
    if (this.firework) {
      const fw = this.firework;
      fw.age += delta;
      if (fw.age >= fw.life) {
        this.firework = null;
      } else {
        ctx.save();
        const shade = smoothstepLocal(0, 0.25, fw.age - fw.boomTime)
          * (1 - smoothstepLocal(fw.holdEnd, fw.life, fw.age));
        if (shade > 0.01) {
          ctx.globalCompositeOperation = 'source-over';
          ctx.save();
          ctx.translate(fw.centerX, fw.centerY);
          ctx.scale(1, 0.46);
          const backdrop = ctx.createRadialGradient(
            0,
            0,
            fw.shadeRadius * 0.12,
            0,
            0,
            fw.shadeRadius,
          );
          backdrop.addColorStop(0, `rgba(5, 3, 2, ${0.7 * shade})`);
          backdrop.addColorStop(0.68, `rgba(5, 3, 2, ${0.48 * shade})`);
          backdrop.addColorStop(1, 'rgba(5, 3, 2, 0)');
          ctx.fillStyle = backdrop;
          ctx.fillRect(-fw.shadeRadius, -fw.shadeRadius, fw.shadeRadius * 2, fw.shadeRadius * 2);
          ctx.restore();
        }
        ctx.globalCompositeOperation = 'lighter';
        if (fw.age < fw.boomTime) {
          const u = fw.age / fw.boomTime;
          const radius = 25 + u * 30;
          this.#drawGlow(ctx, fw.centerX, fw.centerY, radius, 0.5 + u * 0.34, '#ffd38a');
          this.#drawGlow(ctx, fw.centerX, fw.centerY, 11 + u * 8, 0.9, '#fff2d2');
          for (let index = 0; index < 22; index += 1) {
            const angle = (index / 22) * TAU + fw.age * 2.4;
            const orbit = 17 + u * 34 + (index % 5) * 2.3;
            this.#drawGlow(
              ctx,
              fw.centerX + Math.cos(angle) * orbit,
              fw.centerY + Math.sin(angle) * orbit * 0.65,
              1.7 + (index % 3) * 0.55,
              Math.min(1, u * 2) * 0.75,
              index % 2 ? '#ffbd63' : '#ffe8b0',
            );
          }
        } else {
          if (!fw.boomed) {
            fw.boomed = true;
            this.burst(fw.centerX, fw.centerY, { count: 34, power: 1.55, star: true });
          }
          const formEnd = fw.boomTime + fw.formTime;
          for (const particle of fw.particles) {
            let x;
            let y;
            let alpha;
            if (fw.age < formEnd) {
              const k = easeOutCubic((fw.age - fw.boomTime) / fw.formTime);
              x = particle.sx + (particle.tx - particle.sx) * k;
              y = particle.sy + (particle.ty - particle.sy) * k;
              alpha = Math.min(1, k * 2);
            } else if (fw.age < fw.holdEnd) {
              x = particle.tx + Math.sin(fw.age * 1.9 + particle.phase) * 1.15;
              y = particle.ty + Math.cos(fw.age * 1.65 + particle.phase) * 1.15;
              alpha = 0.82 + 0.18 * Math.sin(fw.age * 3.6 + particle.phase);
            } else {
              const u = clamp((fw.age - fw.holdEnd) / (fw.life - fw.holdEnd), 0, 1);
              x = this.reducedMotion ? particle.tx : particle.tx + particle.driftX * u * u;
              y = this.reducedMotion ? particle.ty : particle.ty + particle.driftY * u + 100 * u * u;
              alpha = Math.pow(1 - u, 1.6) * 0.9;
            }
            if (alpha <= 0.01) continue;
            if (particle.star) {
              drawCrossStar(ctx, x, y, particle.size * 2.15, alpha, particle.color);
            } else {
              this.#drawGlow(ctx, x, y, particle.size * 1.45, alpha, particle.color);
            }
          }
        }
        ctx.restore();
      }
    }

    // The delivery meteor uses a curved path and hands the card to the tree.
    for (let index = this.deliveries.length - 1; index >= 0; index -= 1) {
      const delivery = this.deliveries[index];
      delivery.age += delta;
      const progress = Math.min(1, delivery.age / delivery.life);
      const pathPoint = (value) => {
        const t = easeInOutCubic(value);
        const inverse = 1 - t;
        return [
          inverse * inverse * delivery.sx + 2 * inverse * t * delivery.cx + t * t * delivery.tx,
          inverse * inverse * delivery.sy + 2 * inverse * t * delivery.cy + t * t * delivery.ty,
        ];
      };
      const [headX, headY] = pathPoint(progress);
      const [tailX, tailY] = pathPoint(Math.max(0, progress - 0.12));
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(1, progress * 8) * (1 - smoothstepLocal(0.93, 1, progress));
      const trail = ctx.createLinearGradient(tailX, tailY, headX, headY);
      trail.addColorStop(0, 'rgba(255, 155, 56, 0)');
      trail.addColorStop(0.5, 'rgba(255, 183, 86, .36)');
      trail.addColorStop(1, 'rgba(255, 249, 230, 1)');
      ctx.strokeStyle = trail;
      ctx.lineWidth = 2.25;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(headX, headY);
      ctx.stroke();
      this.#drawGlow(ctx, headX, headY, 17, 0.65, '#ffba5f');
      drawCrossStar(ctx, headX, headY, 5.4, 0.95, '#fff2d5');
      ctx.restore();

      if (progress >= 1) {
        const callback = delivery.onArrive;
        this.deliveries.splice(index, 1);
        this.burst(delivery.tx, delivery.ty, { count: 30, power: 1.35, star: true });
        callback();
      }
    }

    // Hidden tree-top easter egg: a heart made of sparks, then a soft golden
    // rain, briefly drifts through the same 2D sky.
    for (let index = this.heartBursts.length - 1; index >= 0; index -= 1) {
      const heart = this.heartBursts[index];
      heart.age += delta;
      if (heart.age >= heart.life) {
        this.heartBursts.splice(index, 1);
        continue;
      }
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const particle of heart.particles) {
        const localAge = heart.age - particle.delay;
        if (localAge <= 0) continue;
        let x;
        let y;
        let alpha;
        if (localAge < 0.44) {
          const k = easeOutCubic(localAge / 0.44);
          x = particle.sx + (particle.tx - particle.sx) * k;
          y = particle.sy + (particle.ty - particle.sy) * k;
          alpha = Math.min(1, k * 2.1);
        } else if (localAge < 2.08) {
          x = particle.tx + Math.sin(localAge * 1.8 + particle.phase) * 1.25;
          y = particle.ty + Math.cos(localAge * 1.5 + particle.phase) * 1.25;
          alpha = 0.84 + 0.16 * Math.sin(localAge * 3.8 + particle.phase);
        } else {
          const u = clamp((localAge - 2.08) / (heart.life - 2.08), 0, 1);
          x = particle.tx + (particle.tx - heart.x) * u * 0.12 + Math.sin(particle.phase + u * 3) * 8 * u;
          y = particle.ty - u * 45 - u * u * 90;
          alpha = Math.pow(1 - u, 1.55);
        }
        if (alpha <= 0.01) continue;
        if (particle.star) {
          drawCrossStar(ctx, x, y, particle.size * 2.35, alpha, particle.color);
        } else {
          this.#drawGlow(ctx, x, y, particle.size * 1.8, alpha, particle.color);
        }
      }
      ctx.restore();
    }
  }

  destroy() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.boundResize);
  }
}
