// FAULTLINE ICE — a curling game where hard takeouts fracture the sheet.
// The cracks stay: later stones drag and deflect crossing a fault line,
// and sweeping melts a crack shut. The ice remembers every hit.
// Keyboard + mouse, fully offline, no libraries. Canvas 1280x720.
'use strict';
(() => {
const D = FI_DATA;
const cv = document.getElementById('cv'), ctx = cv.getContext('2d');
const W = 1280, H = 720;
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') || '';
let seed = parseInt(params.get('seed') || '0', 10) || (SHOT ? 7 : (Date.now() % 100000));
function rng() { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
const rr = (a, b) => a + rng() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// ---- sheet geometry (world units; x along the sheet, y across) ----
const SHEET = { x0: 0, x1: 64, halfW: 11, hackX: 4, hog1: 14, hog2: 44,
  house: { x: 54, y: 0 }, houseR: 5.6, rings: [5.6, 3.9, 2.2, 0.75], teeX: 54, backX: 60.4 };
const STONE_R = 0.95;
// perspective quad: far edge (y=-11) narrower and higher than the near edge
const QUAD = { tl: [168, 148], tr: [1112, 148], br: [1252, 536], bl: [28, 536] };
function proj(x, y) {
  const u = x / SHEET.x1, v = (y + SHEET.halfW) / (2 * SHEET.halfW);
  const tx = QUAD.tl[0] + (QUAD.tr[0] - QUAD.tl[0]) * u, ty = QUAD.tl[1];
  const bx = QUAD.bl[0] + (QUAD.br[0] - QUAD.bl[0]) * u, by = QUAD.bl[1];
  return [tx + (bx - tx) * v, ty + (by - ty) * v];
}
function scaleAt(y) { const v = (y + SHEET.halfW) / (2 * SHEET.halfW); return 14.8 + 4.4 * v; }
function unproj(px, py) { // inverse bilinear, good enough for aiming
  let x = 32, y = 0;
  for (let i = 0; i < 24; i++) {
    const [sx, sy] = proj(x, y), s = scaleAt(y);
    x += (px - sx) / s; y += (py - sy) / (s * 1.02);
    x = clamp(x, 0, 64); y = clamp(y, -11, 11);
  }
  return { x, y };
}

// ---- match state ----
const S = {
  mode: 'aim', // aim | charge | slide | aiThink | aiSlide | endScore | matchEnd | ledger
  prevMode: 'aim', t: 0, shake: 0, msg: '', msgT: 0,
  rivalIdx: 0, rink: D.RINKS[0], ice: D.ICE[0], stoneSet: D.STONES[0], brush: D.BRUSHES[2],
  wins: 0, losses: 0, unlockedStones: 6, unlockedBrushes: 4,
  end: 1, hammer: 'you', score: { you: 0, ai: 0 }, endScores: [],
  thrown: { you: 0, ai: 0 }, turn: 'you', stones: [], cracks: [], particles: [],
  moving: null, aim: { x: 54, y: 0 }, spin: 1, power: 0, chargeDir: 1, call: 'DRAW',
  sweep: 0, sweepHeat: 0, mouse: { x: 900, y: 340, down: false, lastX: 0, lastY: 0 },
  aiTimer: 0, endTimer: 0, lastEndText: '', result: null, trail: [],
  stats: { cracksMade: 0, cracksMelted: 0, takeouts: 0, deflections: 0 },
  muted: false, frozen: false, ledgerScroll: 0,
};
try {
  const saved = JSON.parse(localStorage.getItem('faultline-ice') || 'null');
  if (saved && !SHOT) Object.assign(S, { rivalIdx: saved.rivalIdx | 0, wins: saved.wins | 0,
    losses: saved.losses | 0, unlockedStones: saved.unlockedStones | 0, unlockedBrushes: saved.unlockedBrushes | 0 });
} catch (e) { /* offline/private mode: play without saving */ }
function save() { try { localStorage.setItem('faultline-ice', JSON.stringify({
  rivalIdx: S.rivalIdx, wins: S.wins, losses: S.losses,
  unlockedStones: S.unlockedStones, unlockedBrushes: S.unlockedBrushes })); } catch (e) {} }

const rival = () => D.RIVALS[clamp(S.rivalIdx, 0, D.RIVALS.length - 1)];
const friction = () => 3.35 * S.ice.friction / S.rink.speed;
const curlK = () => S.ice.curl * S.rink.curl;
const brittle = () => S.ice.crack * S.rink.brittle;

function newMatch(rivalIdx) {
  S.rivalIdx = clamp(rivalIdx, 0, D.RIVALS.length - 1);
  S.rink = D.RINKS[(rng() * D.RINKS.length) | 0];
  S.ice = D.ICE[(rng() * D.ICE.length) | 0];
  S.end = 1; S.hammer = rng() < 0.5 ? 'you' : 'ai';
  S.score = { you: 0, ai: 0 }; S.endScores = []; S.result = null;
  S.stats = { cracksMade: 0, cracksMelted: 0, takeouts: 0, deflections: 0 };
  startEnd(true);
  say('END 1 — ' + (S.hammer === 'you' ? 'YOU HOLD THE HAMMER' : rival().name.toUpperCase() + ' HOLDS THE HAMMER'));
}
function startEnd(first) {
  S.stones = []; S.moving = null; S.trail = [];
  S.thrown = { you: 0, ai: 0 };
  if (!first) { // partial resurface between ends: faults heal but never fully vanish
    for (const c of S.cracks) c.health *= 0.55;
    S.cracks = S.cracks.filter(c => c.health > 0.12);
  } else S.cracks = [];
  S.turn = S.hammer === 'you' ? 'ai' : 'you'; // hammer throws last
  nextTurn();
}
function stonesLeft(team) { return D.STONES_PER_TEAM - S.thrown[team]; }
function nextTurn() {
  if (S.thrown.you >= D.STONES_PER_TEAM && S.thrown.ai >= D.STONES_PER_TEAM) return finishEnd();
  S.turn = S.turn === 'you' ? 'ai' : 'you';
  if (stonesLeft(S.turn) <= 0) S.turn = S.turn === 'you' ? 'ai' : 'you';
  if (S.turn === 'you') { S.mode = 'aim'; setCall(S.call); }
  else { S.mode = 'aiThink'; S.aiTimer = 1.1; }
}
function say(m) { S.msg = m; S.msgT = 3.2; }

// ---- shot calls: presets that move the aim point and suggested power ----
function bestStone(team) {
  let best = null;
  for (const st of S.stones) if (st.team === team && dist(st, SHEET.house) < SHEET.houseR + STONE_R)
    if (!best || dist(st, SHEET.house) < dist(best, SHEET.house)) best = st;
  return best;
}
function setCall(call) {
  S.call = call;
  if (call === 'DRAW') S.aim = { x: SHEET.house.x, y: 0 };
  else if (call === 'GUARD') S.aim = { x: 47.2, y: bestStone('you') ? bestStone('you').y * 0.8 : 0 };
  else { const t = bestStone('ai'); S.aim = t ? { x: t.x, y: t.y } : { x: SHEET.house.x, y: 0 }; }
}
function speedFor(targetX, extra) { // speed so friction stops the stone near targetX
  const d = Math.max(4, targetX - SHEET.hackX);
  return Math.sqrt(2 * friction() * d) * (extra || 1);
}

// ---- throwing + physics ----
function throwStone(team, angle, speed, spin) {
  const st = { team, x: SHEET.hackX, y: clamp(Math.tan(angle) * 0, -2, 2),
    vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, spin,
    rot: rr(0, 6.28), moving: true, id: S.stones.length + S.thrown.you + S.thrown.ai };
  st.y = 0;
  S.stones.push(st); S.moving = st; S.trail = []; S.sweep = 0;
  S.thrown[team]++;
  S.mode = team === 'you' ? 'slide' : 'aiSlide';
  sound('release');
  return st;
}
function crackNear(x, y) { // nearest crack segment within reach
  let best = null;
  for (const c of S.cracks) for (let i = 0; i + 1 < c.pts.length; i++) {
    const a = c.pts[i], b = c.pts[i + 1];
    const abx = b.x - a.x, aby = b.y - a.y, L2 = abx * abx + aby * aby || 1e-6;
    const t = clamp(((x - a.x) * abx + (y - a.y) * aby) / L2, 0, 1);
    const px = a.x + abx * t, py = a.y + aby * t;
    const d = Math.hypot(x - px, y - py);
    if (d < 0.85 && (!best || d < best.d)) best = { c, d, px, py, dirx: abx / Math.sqrt(L2), diry: aby / Math.sqrt(L2) };
  }
  return best;
}
function spawnCracks(x, y, impact) {
  const branches = Math.round(clamp(2.4 + impact * 0.34, 3, 6) * brittle());
  for (let b = 0; b < branches; b++) {
    let ang = (b / branches) * Math.PI * 2 + rr(-0.4, 0.4);
    let px = x, py = y; const pts = [{ x: px, y: py }];
    const segs = 3 + (rng() * 3 | 0);
    for (let i = 0; i < segs; i++) {
      ang += rr(-0.55, 0.55);
      const len = rr(0.8, 1.6) * clamp(brittle(), 0.7, 1.35);
      px = clamp(px + Math.cos(ang) * len, 1, 63); py = clamp(py + Math.sin(ang) * len, -10.6, 10.6);
      pts.push({ x: px, y: py });
    }
    S.cracks.push({ pts, health: 1, w: rr(0.09, 0.19) * clamp(impact / 7, 0.6, 1.3) });
  }
  S.stats.cracksMade += branches;
  for (let i = 0; i < 46; i++) S.particles.push({ x, y, vx: rr(-4, 4), vy: rr(-4, 4), life: rr(0.3, 0.9), r: rr(0.06, 0.2) });
  S.shake = Math.min(7, impact * 0.55);
  sound('crack');
  say('FAULT LINE! THE ICE FRACTURES — LATER STONES WILL DEFLECT HERE');
}
function stepStone(st, dt, sweeping) {
  const sp = Math.hypot(st.vx, st.vy);
  if (sp <= 0.02) { st.vx = st.vy = 0; return; }
  const brushPow = st.team === 'you' ? S.brush.power : 1.05;
  let a = friction() * (sweeping ? 1 - 0.34 * brushPow * S.sweep : 1);
  const hit = crackNear(st.x, st.y);
  if (hit) { // fault line: drag + groove deflection along the crack
    a += 5.2 * hit.c.health;
    const along = st.vx * hit.dirx + st.vy * hit.diry;
    const pull = 2.6 * hit.c.health * dt;
    st.vx += (hit.dirx * along - st.vx) * pull * 0.35 + (hit.px - st.x) * pull;
    st.vy += (hit.diry * along - st.vy) * pull * 0.35 + (hit.py - st.y) * pull;
    if (!st._deflected) { st._deflected = true; S.stats.deflections++; }
    if (sweeping && S.sweep > 0.25) { // sweeping melts the fault shut
      hit.c.health -= dt * 0.30 * brushPow * S.sweep;
      if (hit.c.health <= 0.1) { S.cracks.splice(S.cracks.indexOf(hit.c), 1); S.stats.cracksMelted++; say('FAULT MELTED SHUT BY THE BRUSHES'); }
    }
  }
  const curl = st.spin * 1.55 * curlK() / (sp * 0.32 + 1) * (sweeping ? 1 - 0.45 * S.sweep : 1);
  const px = -st.vy / sp, py = st.vx / sp; // left of travel
  st.vx += px * curl * dt; st.vy += py * curl * dt;
  const ns = Math.max(0, sp - a * dt), k = sp > 0 ? ns / sp : 0;
  st.vx *= k; st.vy *= k;
  st.x += st.vx * dt; st.y += st.vy * dt;
  st.rot += sp * dt * 0.55 * (st.spin || 0.4);
}
function collide(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = STONE_R * 2;
  if (d === 0 || d >= min) return;
  const nx = dx / d, ny = dy / d, overlap = (min - d) / 2;
  a.x -= nx * overlap; a.y -= ny * overlap; b.x += nx * overlap; b.y += ny * overlap;
  const rvx = b.vx - a.vx, rvy = b.vy - a.vy, vn = rvx * nx + rvy * ny;
  if (vn >= 0) return;
  const impact = -vn, e = 0.92; // granite on granite: lively
  const j = -(1 + e) * vn / 2;
  a.vx -= j * nx; a.vy -= j * ny; b.vx += j * nx; b.vy += j * ny;
  a.spin *= 0.6; b.spin = a.spin * 0.5;
  sound('clack');
  if (impact > 4.6) spawnCracks((a.x + b.x) / 2, (a.y + b.y) / 2, impact);
  else for (let i = 0; i < 10; i++) S.particles.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, vx: rr(-2, 2), vy: rr(-2, 2), life: rr(0.2, 0.5), r: rr(0.05, 0.14) });
}
function physics(dt) {
  const sub = 4, h = dt / sub;
  for (let s = 0; s < sub; s++) {
    for (const st of S.stones) if (Math.hypot(st.vx, st.vy) > 0.02)
      stepStone(st, h, st === S.moving && S.sweep > 0.05);
    for (let i = 0; i < S.stones.length; i++) for (let j = i + 1; j < S.stones.length; j++)
      collide(S.stones[i], S.stones[j]);
  }
  const m = S.moving;
  if (m) {
    S.trail.push({ x: m.x, y: m.y, sweep: S.sweep });
    if (S.trail.length > 220) S.trail.shift();
    const anyMoving = S.stones.some(st => Math.hypot(st.vx, st.vy) > 0.09);
    if (!anyMoving) settleThrow();
  }
  for (const p of S.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.92; p.vy *= 0.92; p.life -= dt; }
  S.particles = S.particles.filter(p => p.life > 0);
}
function settleThrow() {
  // remove stones out of play: past the back line, off the sides, short of the far hog
  const before = S.stones.length;
  S.stones = S.stones.filter(st => st.x < SHEET.backX + 0.4 && Math.abs(st.y) < 10.3 && st.x > SHEET.hog2 - 0.6);
  if (S.stones.length < before) say('STONE OUT OF PLAY');
  for (const st of S.stones) { st.vx = st.vy = 0; delete st._deflected; }
  S.moving = null; S.sweep = 0;
  nextTurn();
}

// ---- scoring an end ----
function endScore() {
  const inHouse = S.stones.filter(st => dist(st, SHEET.house) < SHEET.houseR + STONE_R)
    .sort((a, b) => dist(a, SHEET.house) - dist(b, SHEET.house));
  if (!inHouse.length) return { team: null, pts: 0 };
  const team = inHouse[0].team;
  let pts = 0;
  for (const st of inHouse) { if (st.team === team) pts++; else break; }
  return { team, pts };
}
function finishEnd() {
  const r = endScore();
  S.endScores.push(r);
  if (r.team) { S.score[r.team] += r.pts; S.hammer = r.team === 'you' ? 'ai' : 'you'; }
  S.lastEndText = r.team
    ? (r.team === 'you' ? 'YOU SCORE ' : rival().name.toUpperCase() + ' SCORES ') + r.pts + ' IN END ' + S.end
    : 'BLANK END — NO SCORE, HAMMER STAYS';
  say(S.lastEndText);
  S.mode = 'endScore'; S.endTimer = 3.4;
  sound(r.team === 'you' ? 'cheer' : 'low');
}
function afterEnd() {
  if (S.end >= D.ENDS) return finishMatch();
  S.end++; startEnd(false);
  say('END ' + S.end + ' OF ' + D.ENDS + ' — ' + (S.hammer === 'you' ? 'YOUR HAMMER' : 'HAMMER TO ' + rival().name.toUpperCase()));
}
function finishMatch() {
  const won = S.score.you > S.score.ai, tied = S.score.you === S.score.ai;
  S.result = { won, tied, you: S.score.you, ai: S.score.ai, rival: rival().name };
  if (won) { S.wins++; S.unlockedStones = Math.min(D.STONES.length, S.unlockedStones + 1);
    S.unlockedBrushes = Math.min(D.BRUSHES.length, S.unlockedBrushes + 1); }
  else if (!tied) S.losses++;
  save();
  S.mode = 'matchEnd';
  sound(won ? 'cheer' : 'low');
}

// ---- AI skip: reads the house, picks draw / guard / takeout, throws for real ----
function aiThrow() {
  const rv = rival();
  const mine = bestStone('ai'), theirs = bestStone('you');
  const late = S.end >= 8, leading = S.score.ai > S.score.you;
  let target, extra = 1, callName;
  const wantTakeout = theirs && (!mine || dist(theirs, SHEET.house) < dist(mine, SHEET.house)) &&
    (rv.style === 2 || rng() < 0.45 + rv.style * 0.15);
  if (wantTakeout) { target = { x: theirs.x, y: theirs.y }; extra = 1.24; callName = 'TAKEOUT'; }
  else if (mine && leading && late && rng() < 0.6) { target = { x: 47.2, y: mine.y * 0.8 }; callName = 'GUARD'; }
  else { target = { x: SHEET.house.x + rr(-1.2, 1.2), y: rr(-1.6, 1.6) }; callName = 'DRAW'; }
  // choose the curl side whose path crosses fewer fault lines
  let spin = rng() < 0.5 ? 1 : -1;
  const crackCost = s => { let c = 0; for (let x = 16; x < target.x; x += 3) if (crackNear(x, target.y + s * 1.4)) c++; return c; };
  if (crackCost(spin) > crackCost(-spin)) spin = -spin;
  const err = rv.err;
  const gauss = () => (rng() + rng() + rng() - 1.5) / 1.5;
  const aimY = target.y + gauss() * err * 1.15 - spin * 1.55; // allow for curl
  const angle = Math.atan2(aimY, target.x - SHEET.hackX);
  const speed = speedFor(target.x, extra) * (1 + gauss() * err * 0.028);
  say(rv.name.toUpperCase() + ' CALLS ' + callName);
  throwStone('ai', angle, speed, spin);
}
function aiSweep(dt) { // sweep when short of the house or crossing a fault to melt it
  const m = S.moving; if (!m) return;
  const sp = Math.hypot(m.vx, m.vy);
  const stopX = m.x + (sp * sp) / (2 * friction());
  const want = (stopX < SHEET.house.x - 3.4 && m.x > 24) || !!crackNear(m.x + 1.2, m.y);
  S.sweep = clamp(S.sweep + (want ? dt * 2.4 : -dt * 3), 0, 1);
}

// ---- sound: tiny synth, no assets ----
let AC = null;
function sound(kind) {
  if (S.muted || SHOT) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
    o.connect(g); g.connect(AC.destination);
    if (kind === 'clack') { o.type = 'square'; o.frequency.setValueAtTime(1900, t); o.frequency.exponentialRampToValueAtTime(700, t + 0.07); g.gain.setValueAtTime(0.12, t); }
    else if (kind === 'crack') { o.type = 'sawtooth'; o.frequency.setValueAtTime(320, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.4); g.gain.setValueAtTime(0.22, t); }
    else if (kind === 'cheer') { o.type = 'triangle'; o.frequency.setValueAtTime(523, t); o.frequency.setValueAtTime(784, t + 0.14); g.gain.setValueAtTime(0.14, t); }
    else if (kind === 'low') { o.type = 'triangle'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(147, t + 0.35); g.gain.setValueAtTime(0.14, t); }
    else { o.type = 'sine'; o.frequency.setValueAtTime(330, t); g.gain.setValueAtTime(0.05, t); }
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    o.start(t); o.stop(t + 0.5);
  } catch (e) { /* sound is optional */ }
}

// ================= rendering =================
const FONT = '"Trebuchet MS","Segoe UI",Verdana,sans-serif';
function text(str, x, y, size, color, align, weight) {
  ctx.font = (weight || 700) + ' ' + size + 'px ' + FONT;
  ctx.fillStyle = color; ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
function rrect(x, y, w, h, r, fill, stroke) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}
// deterministic decoration (pebble ice, crowd) — fixed seed, never flickers
const deco = (() => { let s = 1234567; const R = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const pebble = [], crowd = [], scratches = [];
  for (let i = 0; i < 1100; i++) pebble.push([R() * 64, R() * 22 - 11, R()]);
  for (let i = 0; i < 420; i++) crowd.push([R(), R(), R()]);
  for (let i = 0; i < 60; i++) scratches.push([R() * 64, R() * 20 - 10, R() * 6 + 2, R()]);
  return { pebble, crowd, scratches };
})();
let BUTTONS = [];
function button(x, y, w, h, label, action, active, sub) {
  BUTTONS.push({ x, y, w, h, action });
  rrect(x, y, w, h, 10, active ? '#e2483d' : 'rgba(16,42,66,0.92)', active ? '#ffd9d4' : '#3d6a8f');
  text(label, x + w / 2, y + h / 2 - (sub ? 9 : 0), 19, '#ffffff', 'center', 800);
  if (sub) text(sub, x + w / 2, y + h / 2 + 14, 12, '#bcd9ea', 'center', 600);
}
function drawArena() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0d2136'); g.addColorStop(0.5, '#12314e'); g.addColorStop(1, '#0a1a2b');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // floodlight glows
  for (const fx of [180, 640, 1100]) {
    const rg = ctx.createRadialGradient(fx, 96, 8, fx, 96, 300);
    rg.addColorStop(0, 'rgba(190,230,255,0.30)'); rg.addColorStop(1, 'rgba(190,230,255,0)');
    ctx.fillStyle = rg; ctx.fillRect(fx - 300, 0, 600, 400);
    ctx.fillStyle = '#dff3ff'; ctx.beginPath(); ctx.arc(fx, 96, 7, 0, 7); ctx.fill();
  }
  // crowd banks far + near
  for (const [y0, rows] of [[100, 1], [542, 3]]) {
    ctx.fillStyle = '#0e2a44'; ctx.fillRect(0, y0 - 4, W, rows * 13 + 8);
    deco.crowd.forEach((c, i) => {
      const row = i % rows, x = c[0] * W, y = y0 + row * 13 + c[1] * 5;
      ctx.fillStyle = ['#7fb3d5', '#e8b4a0', '#a9cce3', '#f2d5a0', '#95b8d0'][(c[2] * 5) | 0];
      ctx.beginPath(); ctx.arc(x, y, 3.4, 0, 7); ctx.fill();
      ctx.fillRect(x - 3.4, y + 3, 6.8, 5);
    });
  }
  // far boards with arena signage, painted over the crowd bank
  ctx.fillStyle = '#123a5c'; ctx.fillRect(0, 114, W, 30);
  ctx.fillStyle = '#f4f9fc'; ctx.fillRect(0, 140, W, 9);
  ctx.fillStyle = '#123a5c'; ctx.fillRect(0, 149, W, 3);
  text('FAULTLINE ICE  •  THE ICE REMEMBERS EVERY HIT  •  ' + S.rink.name.toUpperCase(), W / 2, 129, 22, '#ffe9a8', 'center', 900);
}
function sheetPath() {
  ctx.beginPath();
  ctx.moveTo(QUAD.tl[0], QUAD.tl[1]); ctx.lineTo(QUAD.tr[0], QUAD.tr[1]);
  ctx.lineTo(QUAD.br[0], QUAD.br[1]); ctx.lineTo(QUAD.bl[0], QUAD.bl[1]); ctx.closePath();
}
function lineWorld(x1, y1, x2, y2, color, width) {
  const [ax, ay] = proj(x1, y1), [bx, by] = proj(x2, y2);
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
}
function ringWorld(cx, cy, r, fill) {
  ctx.beginPath();
  for (let i = 0; i <= 56; i++) { const a = i / 56 * Math.PI * 2; const [x, y] = proj(cx + Math.cos(a) * r, cy + Math.sin(a) * r); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}
function drawSheet() {
  sheetPath();
  const g = ctx.createLinearGradient(0, 148, 0, 536);
  g.addColorStop(0, S.rink.tint); g.addColorStop(0.55, '#e8f6fb'); g.addColorStop(1, '#cfeaf5');
  ctx.fillStyle = g; ctx.fill();
  ctx.save(); sheetPath(); ctx.clip();
  // pebble texture + old skate scratches
  for (const p of deco.pebble) { const [x, y] = proj(p[0], p[1]); ctx.fillStyle = p[2] > 0.5 ? 'rgba(255,255,255,0.5)' : 'rgba(120,170,200,0.28)'; ctx.fillRect(x, y, 2.2, 1.6); }
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1;
  for (const s of deco.scratches) { const [x, y] = proj(s[0], s[1]); const [x2, y2] = proj(s[0] + s[2], s[1] + (s[3] - 0.5)); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x2, y2); ctx.stroke(); }
  // centre line + hog lines + tee/back lines
  lineWorld(0, 0, 64, 0, 'rgba(46,111,216,0.35)', 3);
  lineWorld(SHEET.hog1, -11, SHEET.hog1, 11, 'rgba(226,72,61,0.75)', 7);
  lineWorld(SHEET.hog2, -11, SHEET.hog2, 11, 'rgba(226,72,61,0.75)', 7);
  lineWorld(SHEET.teeX, -11, SHEET.teeX, 11, 'rgba(30,60,90,0.45)', 3);
  lineWorld(SHEET.backX, -11, SHEET.backX, 11, 'rgba(30,60,90,0.45)', 3);
  text('HOG', ...proj(SHEET.hog2 - 0.4, -9.6), 15, 'rgba(160,40,32,0.8)', 'center', 900);
  // the house: concentric rings, button at centre
  ringWorld(SHEET.house.x, 0, SHEET.rings[0], '#2e6fd8');
  ringWorld(SHEET.house.x, 0, SHEET.rings[1], '#f4f9fc');
  ringWorld(SHEET.house.x, 0, SHEET.rings[2], '#e2483d');
  ringWorld(SHEET.house.x, 0, SHEET.rings[3], '#f4f9fc');
  // delivery-end house (faint) + centre-ice branding
  ringWorld(10, 0, SHEET.rings[0], 'rgba(46,111,216,0.20)');
  ringWorld(10, 0, SHEET.rings[1], 'rgba(244,249,252,0.35)');
  ringWorld(10, 0, SHEET.rings[2], 'rgba(226,72,61,0.22)');
  const [lx, ly] = proj(29, 0);
  ctx.save(); ctx.translate(lx, ly); ctx.rotate(-0.035);
  text('FAULTLINE', 0, 0, 44, 'rgba(18,58,92,0.20)', 'center', 900); ctx.restore();
  // hack
  const [hx, hy] = proj(SHEET.hackX, 0);
  ctx.fillStyle = '#22384f'; ctx.fillRect(hx - 16, hy - 5, 32, 10);
  text('HACK', hx, hy + 22, 13, 'rgba(30,60,90,0.75)', 'center', 800);
  drawCracks();
  drawTrail();
  ctx.restore();
  sheetPath(); ctx.strokeStyle = '#7fb6d4'; ctx.lineWidth = 3; ctx.stroke();
}
function drawCracks() {
  for (const c of S.cracks) {
    const a = clamp(c.health, 0, 1);
    for (const [off, col, wMul] of [[2.2, 'rgba(255,255,255,' + (0.75 * a) + ')', 2.1], [0, 'rgba(18,52,84,' + (0.92 * a) + ')', 1]]) {
      ctx.strokeStyle = col; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(1.4, c.w * 13 * wMul);
      ctx.beginPath();
      c.pts.forEach((p, i) => { const [x, y] = proj(p.x, p.y); i ? ctx.lineTo(x + off, y + off) : ctx.moveTo(x + off, y + off); });
      ctx.stroke();
    }
    // frost sparkle along the fault
    ctx.fillStyle = 'rgba(255,255,255,' + (0.85 * a) + ')';
    for (const p of c.pts) { const [x, y] = proj(p.x, p.y); ctx.fillRect(x - 1.5, y - 1.5, 3, 3); }
  }
}
function drawTrail() { // glossy brush trail behind the sliding stone
  if (S.trail.length < 2) return;
  for (let i = 1; i < S.trail.length; i++) {
    const p = S.trail[i], q = S.trail[i - 1];
    const [x, y] = proj(p.x, p.y), [x2, y2] = proj(q.x, q.y);
    const wdt = 5 + p.sweep * 20;
    ctx.strokeStyle = 'rgba(70,150,205,' + (0.16 + p.sweep * 0.27) + ')';
    ctx.lineWidth = wdt; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x2, y2); ctx.lineTo(x, y); ctx.stroke();
    if (p.sweep > 0.4 && i % 3 === 0) { ctx.fillStyle = 'rgba(255,240,190,0.8)'; ctx.fillRect(x - 2, y - 2, 4, 4); }
  }
}
function drawStone(st) {
  const [x, y] = proj(st.x, st.y), s = scaleAt(st.y), r = STONE_R * s;
  ctx.fillStyle = 'rgba(20,50,80,0.30)';
  ctx.beginPath(); ctx.ellipse(x + r * 0.22, y + r * 0.42, r * 1.02, r * 0.5, 0, 0, 7); ctx.fill();
  const granite = st.team === 'you' ? S.stoneSet.granite : '#7d838c';
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.15, x, y, r * 1.05);
  g.addColorStop(0, '#e9edf1'); g.addColorStop(0.45, granite); g.addColorStop(1, '#4a5058');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(25,40,60,0.55)'; ctx.lineWidth = 2; ctx.stroke();
  // granite speckle, fixed per stone
  let sd = (st.id + 3) * 7919;
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i = 0; i < 14; i++) { sd = (sd * 1103515245 + 12345) & 0x7fffffff; const a = sd / 0x7fffffff * 6.28;
    sd = (sd * 1103515245 + 12345) & 0x7fffffff; const d = sd / 0x7fffffff * r * 0.8;
    ctx.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.92, 2, 2); }
  // running band + coloured handle
  ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = r * 0.16;
  ctx.beginPath(); ctx.arc(x, y, r * 0.78, 0, 7); ctx.stroke();
  const handle = st.team === 'you' ? S.stoneSet.handle : '#1f9e9a';
  ctx.strokeStyle = handle; ctx.lineWidth = r * 0.34; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(x, y, r * 0.44, st.rot, st.rot + Math.PI); ctx.stroke();
  ctx.fillStyle = handle; ctx.beginPath(); ctx.arc(x, y, r * 0.2, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.arc(x - r * 0.38, y - r * 0.44, r * 0.16, 0, 7); ctx.fill();
}
function drawSweepers(st) { // two sweepers flanking the sliding stone, brushes down
  const sp = Math.hypot(st.vx, st.vy); if (sp < 0.4) return;
  const dirx = st.vx / sp, diry = st.vy / sp;
  const col = st.team === 'you' ? '#e2483d' : '#1f9e9a';
  for (const side of [-1, 1]) {
    const wx = st.x + dirx * 1.2 - diry * side * 2.35, wy = st.y + diry * 1.2 + dirx * side * 2.35;
    const [x, y] = proj(wx, wy), s = scaleAt(wy) * 1.55;
    const bob = Math.sin(S.t * 14 + side * 2) * 3;
    const [bx, by] = proj(st.x + dirx * 2.3, st.y + diry * 2.3 + side * 0.4);
    ctx.strokeStyle = '#8a5a33'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y - s * 0.7); ctx.lineTo(bx, by); ctx.stroke();
    ctx.fillStyle = '#f2c94c'; ctx.fillRect(bx - 9, by - 4, 18, 8); // brush head
    ctx.fillStyle = 'rgba(20,50,80,0.3)'; ctx.beginPath(); ctx.ellipse(x, y + s * 0.55, s * 0.55, s * 0.24, 0, 0, 7); ctx.fill();
    ctx.fillStyle = col; rrect(x - s * 0.34, y - s * 1.15 + bob * 0.4, s * 0.68, s * 1.25, s * 0.3, col); // body
    ctx.fillStyle = '#f2c9a4'; ctx.beginPath(); ctx.arc(x, y - s * 1.42 + bob * 0.4, s * 0.34, 0, 7); ctx.fill(); // head
    ctx.fillStyle = '#22384f'; ctx.beginPath(); ctx.arc(x, y - s * 1.55 + bob * 0.4, s * 0.36, Math.PI, 7); ctx.fill(); // cap
    if (S.sweep > 0.3) { ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2;
      for (let i = 0; i < 2; i++) { ctx.beginPath(); ctx.arc(bx, by, 9 + i * 7 + (S.t * 40 % 7), 0, 7); ctx.stroke(); } }
  }
}
function drawParticles() {
  for (const p of S.particles) { const [x, y] = proj(p.x, p.y);
    ctx.fillStyle = 'rgba(255,255,255,' + clamp(p.life, 0, 1) + ')';
    ctx.beginPath(); ctx.arc(x, y, p.r * scaleAt(p.y), 0, 7); ctx.fill(); }
}
function predictPath() { // dotted forecast incl. curl + fault drag (no side effects)
  const angle = Math.atan2(S.aim.y - S.spin * 1.55, S.aim.x - SHEET.hackX);
  const speed = speedFor(S.aim.x, S.call === 'TAKEOUT' ? 1.24 : 1);
  const fake = { team: 'you', x: SHEET.hackX, y: 0, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, spin: S.spin, rot: 0, _deflected: true };
  const pts = [];
  for (let i = 0; i < 340; i++) { stepStone(fake, 1 / 60, false); if (i % 7 === 0) pts.push([fake.x, fake.y]);
    if (Math.hypot(fake.vx, fake.vy) < 0.25 || fake.x > 63) break; }
  return { pts, end: [fake.x, fake.y], angle, speed };
}
function drawHUD() {
  rrect(14, 12, 1252, 84, 14, 'rgba(9,28,47,0.94)', '#2c587e');
  text('FAULTLINE ICE', 34, 42, 34, '#ffffff', 'left', 900);
  text('hard hits fracture the sheet — sweep to melt the fault', 36, 74, 16, '#9fd0ea', 'left', 600);
  // score bug: end, hammer, score, stones left
  const bx = 560;
  rrect(bx, 20, 470, 68, 12, 'rgba(18,52,84,0.95)', '#3d6a8f');
  text('END ' + S.end + '/' + D.ENDS, bx + 66, 54, 24, '#ffe9a8', 'center', 900);
  text('YOU ' + S.score.you, bx + 176, 44, 27, '#ff8a7a', 'center', 900);
  text(rival().name.split(' ').pop().toUpperCase() + ' ' + S.score.ai, bx + 176, 72, 19, '#5fd8d2', 'center', 800);
  text('HAMMER', bx + 292, 38, 15, '#9fd0ea', 'center', 800);
  text(S.hammer === 'you' ? '★ YOU' : '★ ' + rival().name.split(' ').pop().toUpperCase(), bx + 292, 64, 21, '#ffe9a8', 'center', 900);
  for (let i = 0; i < D.STONES_PER_TEAM; i++) {
    ctx.fillStyle = i < stonesLeft('you') ? '#e2483d' : 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.arc(bx + 356 + i * 15, 38, 6, 0, 7); ctx.fill();
    ctx.fillStyle = i < stonesLeft('ai') ? '#1f9e9a' : 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.arc(bx + 356 + i * 15, 58, 6, 0, 7); ctx.fill();
  }
  text('stones left', bx + 408, 78, 12, '#9fd0ea', 'center', 600);
  button(1052, 24, 196, 60, 'TOUR LEDGER', 'ledger', S.mode === 'ledger', D.counts.matchups.toLocaleString() + ' matchups · L');
  if (S.msgT > 0 && S.msg) {
    const w = Math.min(1120, 60 + S.msg.length * 13.5);
    rrect(W / 2 - w / 2, 560, w, 44, 12, 'rgba(9,28,47,0.93)', '#e8b13d');
    text(S.msg, W / 2, 583, 23, '#ffe9a8', 'center', 900);
  }
}
function drawBottom() {
  rrect(14, 614, 1252, 94, 14, 'rgba(9,28,47,0.94)', '#2c587e');
  const calls = [['DRAW', 'to the button · 1'], ['GUARD', 'shield the house · 2'], ['TAKEOUT', 'smash + fracture · 3']];
  calls.forEach((c, i) => button(28 + i * 178, 630, 166, 62, c[0], 'call:' + c[0], S.call === c[0] && S.mode !== 'ledger', c[1]));
  // power meter with PERFECT tick
  const px = 580, pw = 330;
  text(S.mode === 'charge' ? 'RELEASE SPACE TO THROW!' : 'HOLD SPACE — CHARGE', px + pw / 2, 632, 16, '#9fd0ea', 'center', 800);
  rrect(px, 646, pw, 26, 8, '#102a44', '#3d6a8f');
  const grad = ctx.createLinearGradient(px, 0, px + pw, 0);
  grad.addColorStop(0, '#2fae5f'); grad.addColorStop(0.56, '#f2c94c'); grad.addColorStop(1, '#e2483d');
  ctx.fillStyle = grad; ctx.beginPath(); ctx.roundRect(px + 3, 649, Math.max(6, (pw - 6) * S.power), 20, 6); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.fillRect(px + pw * 0.561 - 2, 642, 4, 34);
  text('PERFECT', px + pw * 0.561, 690, 13, '#ffffff', 'center', 900);
  // spin + sweep state
  text('SPIN ' + (S.spin > 0 ? '↷ IN-TURN' : S.spin < 0 ? '↶ OUT-TURN' : '— NONE') + '  (A/D)', 1052, 634, 18, '#eaf6fb', 'center', 800);
  rrect(942, 650, 220, 20, 8, '#102a44', '#3d6a8f');
  ctx.fillStyle = '#5fd8d2'; ctx.beginPath(); ctx.roundRect(945, 653, Math.max(4, 214 * S.sweep), 14, 6); ctx.fill();
  text(S.sweep > 0.05 ? 'SWEEPING! fault melting' : 'hold MOUSE to sweep', 1052, 690, 14, '#9fd0ea', 'center', 700);
}
function drawAim() {
  if (S.mode !== 'aim' && S.mode !== 'charge') return;
  const { pts, end } = predictPath();
  pts.forEach((p, i) => { const [x, y] = proj(p[0], p[1]);
    ctx.fillStyle = i % 2 ? 'rgba(226,72,61,0.95)' : 'rgba(255,255,255,0.95)';
    ctx.beginPath(); ctx.arc(x, y, 5.5, 0, 7); ctx.fill(); });
  const [ex, ey] = proj(end[0], end[1]);
  ctx.strokeStyle = '#e2483d'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(ex, ey, 26, 0, 7); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(ex - 36, ey); ctx.lineTo(ex - 14, ey); ctx.moveTo(ex + 14, ey); ctx.lineTo(ex + 36, ey);
  ctx.moveTo(ex, ey - 36); ctx.lineTo(ex, ey - 14); ctx.moveTo(ex, ey + 14); ctx.lineTo(ex, ey + 36); ctx.stroke();
  // skip's broom target at the aim point
  const [ax, ay] = proj(S.aim.x, S.aim.y);
  ctx.strokeStyle = '#f2c94c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(ax, ay - 34); ctx.lineTo(ax, ay + 6); ctx.stroke();
  ctx.fillStyle = '#f2c94c'; ctx.fillRect(ax - 13, ay + 4, 26, 9);
  // decision card: the call, the fault risk on this line, the trade-off
  const risk = (() => { let c = 0; for (const p of pts) if (crackNear(p[0], p[1])) c++; return c; })();
  const cx = 96, cy = 168;
  rrect(cx, cy, 446, 150, 14, 'rgba(9,28,47,0.95)', '#e8b13d');
  text('THE CALL: ' + S.call, cx + 22, cy + 32, 30, '#ffffff', 'left', 900);
  text(S.call === 'TAKEOUT' ? 'Smash their shot stone out — a hard hit' :
       S.call === 'GUARD' ? 'Park a guard in front of the house —' :
       'Draw to the button and sit shot —', cx + 22, cy + 68, 19, '#cfe8f5', 'left', 600);
  text(S.call === 'TAKEOUT' ? 'fractures the ice for every later stone.' :
       S.call === 'GUARD' ? 'they must curl around it or smash it.' :
       'but the fault lines may drag you short.', cx + 22, cy + 94, 19, '#cfe8f5', 'left', 600);
  text(risk > 2 ? '⚠ LINE CROSSES A FAULT — sweep to melt it' : '✓ clean line, no fault in the way',
    cx + 22, cy + 128, 18, risk > 2 ? '#ffb199' : '#8fe3b0', 'left', 800);
}
function drawFaultTag() {
  if (!S.cracks.length || S.mode === 'aim' || S.mode === 'charge' || S.mode === 'ledger' || S.mode === 'matchEnd') return;
  let cx = 0, cy = 0, n = 0;
  for (const c of S.cracks) for (const p of c.pts) { cx += p.x; cy += p.y; n++; }
  const [x, y] = proj(cx / n, cy / n);
  const label = 'FAULT LINE — stones drag + deflect here';
  ctx.font = '800 19px ' + FONT;
  const w = ctx.measureText(label).width + 34;
  const lx = clamp(x - w / 2, 20, W - w - 20), ly = clamp(y - 128, 158, 470);
  rrect(lx, ly, w, 40, 10, 'rgba(9,28,47,0.94)', '#e8b13d');
  text(label, lx + w / 2, ly + 21, 19, '#ffe9a8', 'center', 800);
  ctx.strokeStyle = '#e8b13d'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x, ly + 40); ctx.lineTo(x, y - 14); ctx.stroke();
  ctx.fillStyle = '#e8b13d'; ctx.beginPath(); ctx.moveTo(x - 8, y - 16); ctx.lineTo(x + 8, y - 16); ctx.lineTo(x, y - 2); ctx.fill();
}
function drawLedger() {
  ctx.fillStyle = 'rgba(6,18,32,0.88)'; ctx.fillRect(0, 0, W, H);
  rrect(30, 24, 1220, 672, 18, 'rgba(10,32,54,0.98)', '#3d6a8f');
  text('TOUR LEDGER', 62, 66, 42, '#ffffff', 'left', 900);
  text('every rink, every rival, every fault — counted from the game data itself', 64, 102, 18, '#9fd0ea', 'left', 600);
  const c = D.counts;
  const stats = [[c.matchups.toLocaleString(), 'matchups\n12 rinks × 16 ice × 24 rivals'],
    [c.kitCombos, 'kit combos\n18 stone sets × 12 brushes'],
    [c.throwsPerMatch, 'throws per match\n10 ends × 8 stones × 2'],
    [S.stats.cracksMade, 'fault branches\nyou have fractured']];
  stats.forEach((s, i) => { const x = 62 + i * 300;
    rrect(x, 124, 282, 104, 12, 'rgba(18,52,84,0.95)', '#2c587e');
    text(String(s[0]), x + 141, 162, 44, '#ffe9a8', 'center', 900);
    s[1].split('\n').forEach((ln, j) => text(ln, x + 141, 198 + j * 20, 15, '#cfe8f5', 'center', 600));
  });
  // rivals ladder, two columns
  text('24 RIVAL SKIPS — THE LADDER', 62, 262, 22, '#5fd8d2', 'left', 900);
  D.RIVALS.forEach((r, i) => {
    const x = 62 + (i % 2) * 330, y = 292 + ((i / 2) | 0) * 30;
    const beaten = i < S.rivalIdx, current = i === S.rivalIdx;
    text((i + 1) + '. ' + r.name, x, y, 17, current ? '#ffe9a8' : beaten ? '#8fe3b0' : '#d7ecf7', 'left', current ? 900 : 600);
    text(r.title + (beaten ? ' ✓' : current ? ' ← HERE' : ''), x + 196, y, 14, current ? '#ffe9a8' : '#7fa8c4', 'left', 600);
  });
  // rinks + ice
  text('12 RINKS', 760, 262, 22, '#5fd8d2', 'left', 900);
  D.RINKS.forEach((r, i) => text('• ' + r.name, 760, 290 + i * 24, 16, r === S.rink ? '#ffe9a8' : '#d7ecf7', 'left', r === S.rink ? 900 : 600));
  text('16 ICE CONDITIONS', 1010, 262, 22, '#5fd8d2', 'left', 900);
  D.ICE.forEach((r, i) => text('• ' + r.name, 1010, 290 + i * 22.5, 15, r === S.ice ? '#ffe9a8' : '#d7ecf7', 'left', r === S.ice ? 900 : 600));
  // collection strip
  text('STONE SETS ' + S.unlockedStones + '/' + D.STONES.length + ' UNLOCKED', 62, 668, 18, '#ff8a7a', 'left', 900);
  D.STONES.forEach((st, i) => { const x = 368 + i * 31;
    ctx.fillStyle = i < S.unlockedStones ? st.handle : 'rgba(255,255,255,0.15)';
    ctx.beginPath(); ctx.arc(x, 668, 12, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.5; ctx.stroke(); });
  text('BRUSHES ' + S.unlockedBrushes + '/' + D.BRUSHES.length, 980, 668, 18, '#5fd8d2', 'left', 900);
  button(1096, 36, 128, 52, 'BACK · L', 'ledger', false);
}
function drawMatchEnd() {
  ctx.fillStyle = 'rgba(6,18,32,0.72)'; ctx.fillRect(0, 0, W, H);
  const r = S.result || { won: true, tied: false, you: S.score.you, ai: S.score.ai, rival: rival().name };
  rrect(240, 120, 800, 430, 20, 'rgba(10,32,54,0.97)', r.won ? '#e8b13d' : '#e2483d');
  text(r.tied ? 'DEAD HEAT' : r.won ? '🏆 VICTORY' : 'DEFEAT', W / 2, 196, 74, r.won ? '#ffe9a8' : '#ffb199', 'center', 900);
  text('YOU ' + r.you + ' — ' + r.ai + ' ' + r.rival.toUpperCase(), W / 2, 262, 40, '#ffffff', 'center', 900);
  text('10 ends · ' + S.rink.name + ' · ' + S.ice.name, W / 2, 306, 20, '#9fd0ea', 'center', 600);
  text('fault branches fractured: ' + S.stats.cracksMade + '   ·   melted shut: ' + S.stats.cracksMelted +
       '   ·   stones deflected: ' + S.stats.deflections, W / 2, 348, 20, '#cfe8f5', 'center', 700);
  // end-by-end strip
  S.endScores.forEach((e, i) => { const x = W / 2 - 225 + i * 50;
    rrect(x, 376, 44, 44, 8, e.team === 'you' ? '#e2483d' : e.team === 'ai' ? '#1f9e9a' : 'rgba(255,255,255,0.16)');
    text(e.pts ? String(e.pts) : '–', x + 22, 399, 22, '#ffffff', 'center', 900); });
  text('tour record: ' + S.wins + ' wins · ' + S.losses + ' losses' +
       (S.lastDefeat ? '   ·   last defeat ' + S.lastDefeat : ''), W / 2, 452, 20, '#ffb199', 'center', 700);
  button(W / 2 - 330, 476, 310, 58, r.won && S.rivalIdx < D.RIVALS.length - 1 ? 'NEXT RIVAL →' : 'REMATCH', 'next', true);
  button(W / 2 + 20, 476, 310, 58, 'TOUR LEDGER · L', 'ledger', false);
}
function render() {
  BUTTONS = [];
  ctx.save();
  if (S.shake > 0.1) ctx.translate(rr(-S.shake, S.shake), rr(-S.shake, S.shake));
  drawArena();
  drawSheet();
  const sorted = [...S.stones].sort((a, b) => a.y - b.y);
  for (const st of sorted) if (st !== S.moving) drawStone(st);
  if (S.moving) { drawSweepers(S.moving); drawStone(S.moving); }
  drawParticles();
  drawFaultTag();
  drawAim();
  ctx.restore();
  drawHUD();
  drawBottom();
  if (S.mode === 'ledger') drawLedger();
  if (S.mode === 'matchEnd') drawMatchEnd();
  if (S.mode === 'endScore') {
    rrect(W / 2 - 380, 268, 760, 120, 16, 'rgba(9,28,47,0.95)', '#e8b13d');
    text(S.lastEndText, W / 2, 312, 40, '#ffe9a8', 'center', 900);
    text('faults heal a little between ends — never all the way', W / 2, 356, 20, '#cfe8f5', 'center', 600);
  }
}

// ================= update + input =================
function update(dt) {
  S.t += dt;
  if (S.msgT > 0) S.msgT -= dt;
  if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 14);
  if (S.frozen) return;
  if (S.mode === 'charge') {
    S.power += S.chargeDir * dt * 0.85;
    if (S.power >= 1) { S.power = 1; S.chargeDir = -1; }
    if (S.power <= 0) { S.power = 0; S.chargeDir = 1; }
  } else if (S.mode === 'slide') {
    const want = S.mouse.down || keys[' '];
    S.sweep = clamp(S.sweep + (want ? dt * (1.6 + S.sweepHeat) : -dt * 2.6), 0, 1);
    S.sweepHeat = Math.max(0, S.sweepHeat - dt * 3);
    physics(dt);
  } else if (S.mode === 'aiSlide') { aiSweep(dt); physics(dt); }
  else if (S.mode === 'aiThink') { S.aiTimer -= dt; if (S.aiTimer <= 0) aiThrow(); }
  else if (S.mode === 'endScore') { S.endTimer -= dt; if (S.endTimer <= 0) afterEnd(); }
}
function playerThrow() {
  const angle = Math.atan2(S.aim.y - S.spin * 1.55, S.aim.x - SHEET.hackX);
  const mult = 0.68 + 0.57 * S.power;
  const speed = speedFor(S.aim.x, S.call === 'TAKEOUT' ? 1.24 : 1) * mult;
  throwStone('you', angle, speed, S.spin);
  say(S.call + ' AWAY — HOLD MOUSE + WIGGLE TO SWEEP');
}
function doAction(a) {
  if (a === 'ledger') {
    if (S.mode === 'ledger') S.mode = S.prevMode;
    else { S.prevMode = S.mode; S.mode = 'ledger'; }
  } else if (a.startsWith('call:')) { if (S.mode === 'aim' || S.mode === 'charge') setCall(a.slice(5)); }
  else if (a === 'next') {
    const won = S.result && S.result.won;
    newMatch(won ? S.rivalIdx + 1 : S.rivalIdx);
  }
}
const keys = {};
addEventListener('keydown', e => {
  if (e.repeat) return;
  keys[e.key] = true;
  const k = e.key.toLowerCase();
  if (k === 'l') doAction('ledger');
  else if (k === 'm') { S.muted = !S.muted; say(S.muted ? 'SOUND OFF' : 'SOUND ON'); }
  else if (k === 'r' && S.mode !== 'ledger') newMatch(S.rivalIdx);
  else if (k === 'a') S.spin = clamp(S.spin - 1, -1, 1);
  else if (k === 'd') S.spin = clamp(S.spin + 1, -1, 1);
  else if (k === '1') doAction('call:DRAW');
  else if (k === '2') doAction('call:GUARD');
  else if (k === '3') doAction('call:TAKEOUT');
  else if (e.key === ' ' && S.mode === 'aim') { S.mode = 'charge'; S.power = 0; S.chargeDir = 1; e.preventDefault(); }
  else if (e.key === 'ArrowLeft') S.aim.y = clamp(S.aim.y - 0.5, -9, 9);
  else if (e.key === 'ArrowRight') S.aim.y = clamp(S.aim.y + 0.5, -9, 9);
  else if (e.key === 'ArrowUp') S.aim.x = clamp(S.aim.x + 0.7, 44, 60);
  else if (e.key === 'ArrowDown') S.aim.x = clamp(S.aim.x - 0.7, 44, 60);
});
addEventListener('keyup', e => {
  keys[e.key] = false;
  if (e.key === ' ' && S.mode === 'charge') playerThrow();
});
function canvasPos(e) {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
cv.addEventListener('mousemove', e => {
  const p = canvasPos(e);
  S.sweepHeat = clamp(S.sweepHeat + Math.hypot(p.x - S.mouse.x, p.y - S.mouse.y) / 260, 0, 1.6);
  S.mouse.x = p.x; S.mouse.y = p.y;
  if ((S.mode === 'aim') && p.y > 150 && p.y < 540) {
    const w = unproj(p.x, p.y);
    if (w.x > 42) S.aim = { x: clamp(w.x, 44, 60), y: clamp(w.y, -9, 9) };
  }
});
cv.addEventListener('mousedown', e => {
  const p = canvasPos(e); S.mouse.down = true;
  for (const b of BUTTONS) if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) { doAction(b.action); return; }
});
addEventListener('mouseup', () => { S.mouse.down = false; });
function fit() {
  const s = Math.min(innerWidth / W, innerHeight / H);
  cv.style.width = (W * s) + 'px'; cv.style.height = (H * s) + 'px';
}
addEventListener('resize', fit); fit();

// ================= staged screenshot states (real game state, frozen) =================
function stageStone(team, x, y, id) { const st = { team, x, y, vx: 0, vy: 0, spin: 1, rot: id * 1.3, id }; S.stones.push(st); return st; }
function stageBase() {
  S.rivalIdx = 11; S.rink = D.RINKS[11]; S.ice = D.ICE[15];
  S.end = 7; S.hammer = 'you'; S.score = { you: 6, ai: 5 };
  S.thrown = { you: 5, ai: 6 }; S.turn = 'you'; S.msg = ''; S.msgT = 0;
  S.stats = { cracksMade: 23, cracksMelted: 4, takeouts: 3, deflections: 6 };
  S.wins = 9; S.losses = 3; S.unlockedStones = 11; S.unlockedBrushes = 7;
  S.lastDefeat = '4–7 vs Vera Sokolova';
  S.stones = []; S.cracks = []; S.trail = []; S.moving = null;
}
function stageShot(n) {
  stageBase();
  // a fault network across the front of the house, from an earlier takeout
  seed = 4242;
  spawnCracks(49.5, 1.8, 8.2); spawnCracks(52.5, -2.6, 5.2);
  S.msg = ''; S.msgT = 0; S.shake = 0; S.particles = [];
  S.stats = { cracksMade: 23, cracksMelted: 4, takeouts: 3, deflections: 6 };
  if (n === 1) { // sliding draw crossing the fault, sweepers melting it
    stageStone('ai', 54.6, -1.1, 1); stageStone('you', 53.2, 2.2, 2);
    stageStone('ai', 56.8, 3.4, 3); stageStone('you', 47.4, -0.6, 4);
    stageStone('ai', 50.8, 5.6, 5); stageStone('you', 57.6, -3.8, 6);
    const m = stageStone('you', 41.5, 4.4, 7); m.vx = 7.5; m.vy = -0.9;
    S.moving = m; S.mode = 'slide'; S.sweep = 0.92;
    for (let i = 0; i < 46; i++) S.trail.push({ x: 27 + i * 0.32, y: 5.9 - i * 0.033, sweep: 0.55 + i / 90 });
    S.msg = 'SWEEP! MELT THE FAULT BEFORE IT DRAGS YOU SHORT'; S.msgT = 99;
  } else if (n === 2) { // the decision: takeout call, line crossing the fault
    stageStone('ai', 54.4, -0.8, 1); stageStone('you', 52.6, 2.6, 2);
    stageStone('ai', 47.6, 0.9, 3); stageStone('you', 56.9, -3.2, 4);
    stageStone('ai', 58.3, 2.8, 5);
    S.mode = 'aim'; S.call = 'TAKEOUT'; S.aim = { x: 54.4, y: -0.8 }; S.spin = 1; S.power = 0.56;
    S.msg = 'END 7 · YOU 6 — 5 · YOUR HAMMER STILL TO COME'; S.msgT = 99;
  } else if (n === 3) {
    stageStone('ai', 54.6, -1.1, 1); stageStone('you', 53.2, 2.2, 2);
    S.mode = 'ledger'; S.prevMode = 'aim';
  } else if (n === 4) {
    stageStone('you', 54.2, 0.4, 1); stageStone('ai', 55.9, -2.4, 2); stageStone('you', 52.8, 2.8, 3);
    S.endScores = [{team:'you',pts:2},{team:'ai',pts:1},{team:null,pts:0},{team:'you',pts:3},{team:'ai',pts:2},
      {team:'you',pts:1},{team:'ai',pts:1},{team:null,pts:0},{team:'you',pts:2},{team:'ai',pts:1}];
    S.result = { won: true, tied: false, you: 8, ai: 5, rival: rival().name };
    S.score = { you: 8, ai: 5 }; S.end = 10;
    S.mode = 'matchEnd';
  }
  S.frozen = true;
}

// ================= boot =================
if (SHOT) stageShot(parseInt(SHOT, 10) || 1);
else newMatch(S.rivalIdx);
let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05); last = now;
  update(dt); render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__FI = { S, D, newMatch, stageShot, setCall, playerThrow, doAction, endScore, crackNear };
})();
