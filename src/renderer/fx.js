// Visual effects: confetti bursts, number count-up and shake. All of them respect the EFFECTS setting.
const fxOff = () => document.documentElement.dataset.fx === 'off';

export function confetti({ count = 160, spread = 1 } = {}) {
  if (fxOff()) return;
  const cv = document.createElement('canvas');
  cv.className = 'confetti';
  const dpr = window.devicePixelRatio || 1;
  cv.width = innerWidth * dpr;
  cv.height = innerHeight * dpr;
  document.body.append(cv);
  const g = cv.getContext('2d');
  g.scale(dpr, dpr);
  const css = getComputedStyle(document.documentElement);
  const colors = ['--accent', '--accent2', '--green', '--gold', '--violet', '--blue'].map(v => css.getPropertyValue(v).trim() || '#fff');
  const parts = Array.from({ length: count }, (_, i) => {
    const side = i % 2 ? 1 : -1;
    const x0 = innerWidth / 2 + side * innerWidth * 0.18 * spread;
    return {
      x: x0, y: innerHeight * 0.42,
      vx: (Math.random() - 0.5) * 14 * spread + side * Math.random() * 4, vy: -Math.random() * 15 - 5,
      r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.4, w: 5 + Math.random() * 7, h: 3 + Math.random() * 5,
      c: colors[i % colors.length], shape: i % 3,
    };
  });
  const t0 = performance.now();
  const frame = t => {
    const age = (t - t0) / 1000;
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of parts) {
      p.vy += 0.42;
      p.vx *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      g.save();
      g.globalAlpha = Math.max(0, 1 - Math.max(0, age - 1.6) / 0.9);
      g.translate(p.x, p.y);
      g.rotate(p.r);
      g.fillStyle = p.c;
      if (p.shape === 0) g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      else if (p.shape === 1) { g.beginPath(); g.arc(0, 0, p.h / 1.4, 0, Math.PI * 2); g.fill(); }
      else { g.beginPath(); g.moveTo(0, -p.w / 2); g.lineTo(p.h / 2, p.w / 2); g.lineTo(-p.h / 2, p.w / 2); g.closePath(); g.fill(); }
      g.restore();
    }
    if (age < 2.6) requestAnimationFrame(frame);
    else cv.remove();
  };
  requestAnimationFrame(frame);
}

export function countUp(el, from, to, ms = 900, onTick) {
  if (fxOff() || from === to) { el.textContent = String(to); return; }
  const t0 = performance.now();
  let last = from;
  const step = t => {
    const k = Math.min(1, (t - t0) / ms);
    const v = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
    el.textContent = String(v);
    if (v !== last && onTick) onTick(v);
    last = v;
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export function shake(el) {
  if (!el || fxOff()) return;
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
  setTimeout(() => el.classList.remove('shake'), 600);
}

export function pop(el) {
  if (!el || fxOff()) return;
  el.classList.remove('pop');
  void el.offsetWidth;
  el.classList.add('pop');
}
