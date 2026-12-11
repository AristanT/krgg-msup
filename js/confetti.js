// Confettis dorés : une toile posée au-dessus de la page le temps de la fête, puis retirée.
// Rien quand le système demande moins d'animations ou que l'onglet est caché.
// burst(x, y) : salve depuis un point de l'écran (l'icône d'une structure) ; shower() : deux canons depuis les coins du bas.
const COLORS = [['#ffd447', '#b8901a'], ['#f5c518', '#a88508'], ['#e3ae35', '#99701c'], ['#fff1b0', '#cdb76a'],
  ['#c9891d', '#7f540f'], ['#fd8c26', '#a9560f'], ['#ffffff', '#d6cbb8'], ['#ffe08a', '#bfa24c']];
const MAX = 700, TAU = Math.PI * 2;
let cv = null, ctx = null, parts = [], raf = 0, last = 0, pending = 0, W = 0, H = 0, dpr = 1;

const quiet = () => document.hidden || !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const rnd = (a, b) => a + Math.random() * (b - a);

function size() {
  if (!cv) return;
  dpr = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
}
function start() {
  if (!cv) {
    cv = document.createElement('canvas');
    cv.className = 'confetti';
    cv.setAttribute('aria-hidden', 'true');
    document.body.appendChild(cv);
    ctx = cv.getContext('2d');
    window.addEventListener('resize', size);
    size();
  }
  if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
}
function stop() {
  if (raf) cancelAnimationFrame(raf);
  raf = 0; parts = [];
  window.removeEventListener('resize', size);
  if (cv) cv.remove();
  cv = ctx = null;
}
// a : direction de départ (radians, -π/2 = vers le haut), sp : ouverture, v : vitesse de départ (px/s), n : nombre
function add(x, y, a, sp, v, n) {
  for (let i = 0; i < n && parts.length < MAX; i++) {
    const k = Math.random(), c = COLORS[(Math.random() * COLORS.length) | 0];
    // 0 : carré de papier, 1 : ruban, 2 : rond, 3 : paillette qui scintille
    const kind = k < .5 ? 0 : k < .78 ? 1 : k < .92 ? 2 : 3;
    parts.push({
      x, y, a: a + rnd(-sp, sp) / 2, v: v * rnd(.35, 1), decay: rnd(.885, .915),
      fall: 0, fmax: rnd(120, 220), wob: rnd(0, TAU), ws: rnd(2, 5), drift: rnd(15, 55),
      rot: rnd(0, TAU), vr: rnd(-7, 7), tilt: rnd(0, TAU), vt: rnd(5, 13), kind,
      w: [rnd(7, 11), rnd(4, 6), rnd(6, 8), rnd(2.5, 4)][kind], h: [rnd(4, 7), rnd(12, 18), 0, 0][kind],
      c: kind === 3 ? '#fff8dc' : c[0], b: kind === 3 ? '#ffe08a' : c[1], t: 0, life: rnd(2.8, 4.4)
    });
  }
}
function later(ms, fn) {
  pending++;
  setTimeout(() => { pending--; if (cv) { fn(); start(); } }, ms);
}
function frame(ts) {
  raf = 0;
  if (!cv) return;
  const dt = Math.min(.034, Math.max(0, (ts - last) / 1000)); last = ts;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  let n = 0;
  for (const p of parts) {
    p.t += dt;
    if (p.t >= p.life || p.y > H + 30) continue;
    parts[n++] = p;
    // vitesse de la salve freinée par l'air, puis chute lente qui ondule
    p.x += Math.cos(p.a) * p.v * dt + Math.cos(p.wob) * p.drift * dt;
    p.y += Math.sin(p.a) * p.v * dt + p.fall * dt;
    p.v *= Math.pow(p.decay, dt * 60);
    p.fall = Math.min(p.fmax, p.fall + 520 * dt);
    p.wob += p.ws * dt; p.rot += p.vr * dt; p.tilt += p.vt * dt;
    // retournement : la face cachée est plus sombre, comme une feuille d'or qui tourne
    const sy = Math.cos(p.tilt), cr = Math.cos(p.rot), sr = Math.sin(p.rot);
    let a = p.t > p.life - .8 ? Math.max(0, (p.life - p.t) / .8) : 1;
    if (p.kind === 3) a *= .45 + .55 * Math.abs(Math.sin(p.t * 9 + p.wob));
    ctx.globalAlpha = a;
    ctx.fillStyle = sy >= 0 ? p.c : p.b;
    ctx.setTransform(cr * dpr, sr * dpr, -sr * sy * dpr, cr * sy * dpr, p.x * dpr, p.y * dpr);
    if (p.h) ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
    else { ctx.beginPath(); ctx.arc(0, 0, p.w / 2, 0, TAU); ctx.fill(); }
  }
  parts.length = n;
  if (!n && !pending) { stop(); return; }
  raf = requestAnimationFrame(frame);
}
export function burst(x, y) {
  if (quiet()) return;
  start();
  add(x, y, -Math.PI / 2, 1.9, 2600, 140);
  later(170, () => add(x, y, -Math.PI / 2, 1.1, 2100, 70));
}
export function shower() {
  if (quiet()) return;
  start();
  const v = Math.max(2400, H * 4.4);
  add(-10, H + 10, -Math.PI / 3, .9, v, 120);
  add(W + 10, H + 10, -2 * Math.PI / 3, .9, v, 120);
  later(260, () => { add(-10, H + 10, -Math.PI / 3, .6, v * .85, 60); add(W + 10, H + 10, -2 * Math.PI / 3, .6, v * .85, 60); });
}
