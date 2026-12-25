const TAU = Math.PI * 2;

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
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

  #spawnShooter() {
    const fromLeft = Math.random() > 0.5;
    const startX = randomBetween(this.width * 0.12, this.width * 0.78);
    const startY = randomBetween(this.height * 0.07, this.height * 0.28);
    const direction = fromLeft ? 1 : -1;
    const speed = randomBetween(520, 760);
    const angle = randomBetween(0.2, 0.42);
    this.shooters.push({
      x: startX,
      y: startY,
      vx: Math.cos(angle) * speed * direction,
      vy: Math.sin(angle) * speed,
      age: 0,
      life: randomBetween(0.72, 1.08),
      length: randomBetween(100, 180),
      width: randomBetween(1.1, 2.1),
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
  }

  destroy() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.boundResize);
  }
}

