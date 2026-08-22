// مؤثرات بصرية على canvas: عملات متطايرة، كونفيتي ذهبي، وميض ذهبي عند الاحتكار.

let cvs, ctx, parts = [], raf = null;

export function initFx(canvas) {
  cvs = canvas;
  ctx = cvs.getContext('2d');
  resize();
  addEventListener('resize', resize);
}

function resize() {
  if (!cvs) return;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  cvs.width = innerWidth * dpr;
  cvs.height = innerHeight * dpr;
  cvs.style.width = innerWidth + 'px';
  cvs.style.height = innerHeight + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function loop() {
  raf = null;
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  const alive = [];
  for (const p of parts) {
    p.vy += p.g;
    p.x += p.vx;
    p.y += p.vy;
    p.vx *= 0.995;
    p.life -= 1;
    p.rot += p.spin;
    if (p.life <= 0 || p.y > innerHeight + 60) continue;

    ctx.save();
    ctx.globalAlpha = Math.min(1, p.life / 26);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    if (p.kind === 'coin') {
      const w = p.size * Math.abs(Math.cos(p.rot * 1.6)) + 2;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, w, p.size, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,80,10,.8)';
      ctx.lineWidth = 1;
      ctx.stroke();
    } else {
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
    }
    ctx.restore();
    alive.push(p);
  }
  parts = alive;
  if (parts.length) raf = requestAnimationFrame(loop);
}

const start = () => { if (!raf) raf = requestAnimationFrame(loop); };

const GOLDS = ['#f6d365', '#e6b422', '#fff6d8', '#c99a12', '#ffe9a8'];

/** رشقة عملات من نقطة (لقبض مبلغ) */
export function coinBurst(x, y, count = 14) {
  if (!ctx) return;
  for (let i = 0; i < count; i++) {
    parts.push({
      kind: 'coin',
      x, y,
      vx: (Math.random() - 0.5) * 6,
      vy: -Math.random() * 7 - 2.5,
      g: 0.32,
      size: 4 + Math.random() * 4,
      color: GOLDS[i % GOLDS.length],
      rot: Math.random() * 6,
      spin: (Math.random() - 0.5) * 0.4,
      life: 70 + Math.random() * 40,
    });
  }
  start();
}

/** كونفيتي من أعلى الشاشة (فوز أو احتكار) */
export function confetti(count = 120) {
  if (!ctx) return;
  for (let i = 0; i < count; i++) {
    parts.push({
      kind: 'strip',
      x: Math.random() * innerWidth,
      y: -20 - Math.random() * 200,
      vx: (Math.random() - 0.5) * 2.4,
      vy: 1.6 + Math.random() * 2.6,
      g: 0.035,
      size: 8 + Math.random() * 9,
      color: GOLDS[i % GOLDS.length],
      rot: Math.random() * 6,
      spin: (Math.random() - 0.5) * 0.32,
      life: 220 + Math.random() * 120,
    });
  }
  start();
}

/** مركز عنصر في إحداثيات الشاشة — لتوجيه الرشقات */
export function centerOf(node) {
  if (!node) return { x: innerWidth / 2, y: innerHeight / 2 };
  const r = node.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

export function clearFx() {
  parts = [];
  if (ctx) ctx.clearRect(0, 0, innerWidth, innerHeight);
}
