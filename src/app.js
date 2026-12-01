import { CHARACTERS, loadImage, prepareCharacter, drawSoftSprite } from './art.js';
import { normalizeLanguage, translate } from './i18n.js';
import { createSpinCombo, clearSpinCombo, stepSpinCombo } from './spin-combo.js';
import { createCelebration, stepCelebration, drawCelebration } from './cozy-effects.js';
import { SCENES } from './scenes.js';
import { clamp, createBody, stepBody, hitTest, localPoint, angleDelta, beginPinch, movePinch, endPinch, gripWorldPoint } from './physics.js';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const canvas = $('#play-canvas');
const ctx = canvas.getContext('2d');
const storageKey = 'chiikawa-little-playground-v1';
let saved = {};
try { const value = JSON.parse(localStorage.getItem(storageKey) || '{}'); if (value && typeof value === 'object') saved = value; } catch { /* Private browsing and corrupt settings are safe to ignore. */ }
const state = {
  selected: CHARACTERS.some(c => c.id === saved.selected) ? saved.selected : 'chiikawa',
  scene: SCENES.some(s => s.id === saved.scene) ? saved.scene : 'grassland',
  softness: Number.isFinite(saved.softness) ? clamp(saved.softness, 0, 1) : .85,
  mode: 'grab', sound: false, language: normalizeLanguage(saved.language || navigator.language),
};
const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
let reducedMotion = motionQuery.matches;
let width = 800, height = 560, floor = 420;
let bodies = [], pointer = null, particles = [], lastTime = 0, animationId = 0, time = 0;
let lastPat = -1000, lastTone = 0;
let audioContext = null;
let saveTimer;
let assetsReady = false;
const art = new Map(), backgrounds = new Map();
const combo = createSpinCombo();
let celebration = null;
const t = (key, values) => translate(state.language, key, values);

function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { const { selected, scene, softness, language } = state; localStorage.setItem(storageKey, JSON.stringify({ selected, scene, softness, language })); } catch { /* Settings are optional. */ }
  }, 200);
}
function announce(message) { $('#announcement').textContent = message; }
const pickerIds = ['character', 'scene', 'settings', 'language'];
function closePickers(focus = false) {
  for (const id of pickerIds) {
    const button = $(`#${id}-button`), panel = $(`#${id}-picker`);
    if (!panel.hidden && focus) button.focus({ preventScroll: true });
    panel.hidden = true; button.setAttribute('aria-expanded', 'false');
  }
}
function selectFriend(id, speak = false) {
  if (!bodies.length || bodies[0].id !== id) {
    releasePointer(true);
    const size = Math.min(320, width * .57, height * .44);
    const body = createBody(id, width / 2, floor - size * .48, size);
    body.hitMask = art.get(id)?.hitMask;
    bodies = [body]; particles = []; resetCombo();
  }
  state.selected = id;
  $$('.friend-card').forEach(button => { const active = button.dataset.character === id; button.classList.toggle('selected', active); button.setAttribute('aria-pressed', String(active)); });
  $('#current-character-icon').src = `./assets/references/${id}-transparent.png`;
  const name = t(id);
  $('#character-button').setAttribute('aria-label', t('currentCharacter', { name }));
  if (speak) announce(t('selected', { name }));
  persist();
}
function setMode(mode) {
  releasePointer(true);
  if (state.mode !== mode) resetCombo();
  state.mode = mode;
  $$('.tool').forEach(button => { const active = button.dataset.tool === mode; button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active)); });
  closePickers();
  canvas.style.cursor = mode === 'grab' ? 'grab' : 'pointer';
  announce(t(`${mode}Hint`));
}
function affection(body, speak = false) {
  body.happy = 1.8;
  const friend = CHARACTERS.find(c => c.id === body.id);
  for (let i = 0; i < (reducedMotion ? 1 : 3); i++) particles.push({ x: body.x + (Math.random() - .5) * body.size * .55, y: body.y - body.size * .35, vx: (Math.random() - .5) * 18, vy: -22 - Math.random() * 20, life: 1.2, max: 1.2, color: friend.color, size: 8 + Math.random() * 6 });
  particles = particles.slice(-24);
  tone(friend.voice, .09, 'sine');
  if (speak) announce(t('happy', { name: t(friend.id) }));
}
function tone(frequency, duration = .12, type = 'sine', volume = .035) {
  if (!state.sound || !audioContext || document.hidden || performance.now() - lastTone < 75) return;
  lastTone = performance.now();
  const oscillator = audioContext.createOscillator(), gain = audioContext.createGain();
  oscillator.type = type;
  const now = audioContext.currentTime;
  oscillator.frequency.setValueAtTime(frequency, now);
  oscillator.frequency.exponentialRampToValueAtTime(frequency * .65, now + duration);
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(volume, now + .008);
  gain.gain.exponentialRampToValueAtTime(.001, now + duration);
  oscillator.connect(gain).connect(audioContext.destination);
  oscillator.start(); oscillator.stop(now + duration + .02);
  oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
}

function resize() {
  const previousWidth = width, previousHeight = height;
  const rect = canvas.getBoundingClientRect();
  // Mobile browser bars can resize the visible height during a touch gesture.
  // Keep that grip intact; orientation/width changes still cancel safely.
  const preserveGrip = !!pointer && Math.abs(rect.width - width) < 2;
  if (!preserveGrip) releasePointer(true);
  width = Math.max(1, rect.width); height = Math.max(1, rect.height); floor = Math.min(height * SCENES.find(scene => scene.id === state.scene).floor, height - 100);
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  const size = Math.min(320, width * .57, height * .44);
  if (!bodies.length) selectFriend(state.selected);
  else if (!preserveGrip) bodies.forEach(body => {
    body.size = size; body.x = clamp(body.x / previousWidth * width, size * .45, width - size * .45);
    body.y = clamp(body.y / previousHeight * height, size * .53, floor - size * .48);
    body.vx = 0; body.vy = 0;
  });
}
function coordinates(event) { const rect = canvas.getBoundingClientRect(); return { x: event.clientX - rect.left, y: event.clientY - rect.top }; }
function pointOn(body, point) { const p = localPoint(body, point); return { x: .5 + p.x / body.size, y: .5 + p.y / (body.size * 1.125) }; }

function press(event) {
  if (!assetsReady || pointer || event.isPrimary === false || event.button !== 0) return;
  const point = coordinates(event);
  const body = [...bodies].reverse().find(body => hitTest(body, point));
  if (!body) return;
  event.preventDefault(); canvas.focus({ preventScroll: true });
  closePickers();
  const now = performance.now();
  pointer = { id: event.pointerId, body, x: point.x, y: point.y, startX: point.x, startY: point.y, lastX: point.x, lastY: point.y, offsetX: body.x - point.x, offsetY: body.y - point.y, startTime: now, lastTime: now, vx: 0, vy: 0, travel: 0, petDistance: 0, angle: Math.atan2(point.y - body.y, point.x - body.x) };
  canvas.setPointerCapture(event.pointerId);
  body.vx = 0; body.vy = 0;
  if (state.mode === 'grab') { beginPinch(body, point); body.surprised = 1; canvas.style.cursor = 'grabbing'; tone(350); }
  if (state.mode === 'squish') { body.squashTarget = .22 + state.softness * .22; body.happy = 2; body.squeezeFace = 1; }
  if (state.mode === 'pet') { affection(body); lastPat = now; }
  const local = pointOn(body, point);
  Object.assign(body.deformation, { x: local.x, y: local.y });
}
function move(event) {
  if (!pointer || pointer.id !== event.pointerId) return;
  event.preventDefault();
  const point = coordinates(event), p = pointer, body = p.body;
  const now = performance.now(), dt = clamp((now - p.lastTime) / 1000, .008, .08);
  const dx = point.x - p.x, dy = point.y - p.y;
  p.vx = p.vx * .5 + clamp(dx / dt, -1300, 1300) * .5;
  p.vy = p.vy * .5 + clamp(dy / dt, -1300, 1300) * .5;
  p.travel += Math.hypot(dx, dy);
  if (state.mode === 'grab') {
    movePinch(body, point);
  } else if (state.mode === 'pet') {
    if (hitTest(body, point)) {
      const local = pointOn(body, point);
      Object.assign(body.deformation, { x: local.x, y: local.y, tx: clamp(dx * 3, -body.size * .13, body.size * .13), ty: clamp(dy * 3, -body.size * .13, body.size * .13) });
      body.happy = 1.8;
      p.petDistance += Math.hypot(dx, dy);
      if (p.petDistance > 16 && now - lastPat > 400) { affection(body); p.petDistance = 0; lastPat = now; }
    } else { body.deformation.tx = 0; body.deformation.ty = 0; }
  } else if (state.mode === 'squish') {
    body.squashTarget = clamp(.3 + (point.y - p.startY) / body.size, -.38, .49);
    body.squeezeFace = .8;
    body.deformation.tx = clamp((point.x - p.startX) * .4, -body.size * .18, body.size * .18);
    body.deformation.ty = clamp((point.y - p.startY) * .2, -body.size * .12, body.size * .12);
  }

  p.lastX = p.x; p.lastY = p.y; p.x = point.x; p.y = point.y; p.lastTime = now;
}
function releasePointer(cancelled = false) {
  if (!pointer) return;
  const p = pointer, body = p.body;
  pointer = null;
  if (body.grip) endPinch(body, cancelled, reducedMotion);
  body.held = false; body.squashTarget = 0;
  body.deformation.tx = 0; body.deformation.ty = 0;
  if (!cancelled) {
    if (state.mode === 'grab' && p.travel < 8) affection(body);
    if (state.mode === 'squish') { affection(body); tone(280, .18); }
  } else { body.vx = 0; body.vy = 0; body.omega = 0; }
  if (canvas.hasPointerCapture(p.id)) canvas.releasePointerCapture(p.id);
  canvas.style.cursor = state.mode === 'grab' ? 'grab' : 'pointer';
}

function setScene(id, notify = false) {
  if (state.scene !== id) resetCombo();
  state.scene = id;
  resize();
  if (bodies[0]) bodies[0].y = floor - bodies[0].size * .48;
  const scene = SCENES.find(item => item.id === id);
  $('#stage').style.background = scene.tint;
  $('#scene-button').setAttribute('aria-label', t('currentScene', { name: t(scene.id) }));
  $$('.scene-card').forEach(button => {
    const active = button.dataset.scene === id;
    button.classList.toggle('active', active); button.setAttribute('aria-pressed', String(active));
  });
  if (notify) announce(t('selected', { name: t(scene.id) }));
  persist();
}
function cover(image) {
  const scale = Math.max(width / image.width, height / image.height);
  const w = image.width * scale, h = image.height * scale;
  ctx.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
}
function drawHeart(p) {
  ctx.save(); ctx.globalAlpha = clamp(p.life / .4, 0, 1) * .8; ctx.translate(p.x, p.y); ctx.scale(p.size / 20, p.size / 20); ctx.fillStyle = p.color;
  ctx.beginPath(); ctx.moveTo(0, 5); ctx.bezierCurveTo(-16, -4, -8, -14, 0, -7); ctx.bezierCurveTo(8, -14, 16, -4, 0, 5); ctx.fill(); ctx.restore();
}
function drawBody(body) {
  const friend = CHARACTERS.find(c => c.id === body.id);
  const lift = clamp((floor - body.size * .48 - body.y) / 200, 0, 1);
  ctx.save();
  ctx.globalAlpha = .11 * (1 - lift * .6); ctx.fillStyle = '#596548';
  ctx.beginPath(); ctx.ellipse(body.x, floor + 2, body.size * (.32 - lift * .1), body.size * .045, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  const sprite = art.get(body.id);
  const squeezing = body.squeezeFace > 0 || Math.abs(body.omega) > 3.2 || body.squash > .23;
  const image = squeezing ? sprite?.squeezed : sprite?.image;
  if (!image) return;
  ctx.save(); ctx.translate(body.x, body.y);
  ctx.rotate(body.angle);
  const breath = reducedMotion || body.held ? 0 : Math.sin(time * 1.9 + CHARACTERS.indexOf(friend) * 2) * .008;
  ctx.scale(1 + body.squash - breath, 1 - body.squash * .7 + breath);
  drawSoftSprite(ctx, image, body.deformation, body.size, body.size * 1.125);
  ctx.restore();
}

function updateComboUI() {
  const badge = $('#spin-combo');
  badge.hidden = combo.count === 0;
  badge.setAttribute('aria-label', t('comboCount', { count: combo.count }));
  $('#combo-count').textContent = String(combo.count);
  $('#combo-message').textContent = celebration?.life > 0 ? t(`milestone${celebration.milestone}`) : '';
  badge.classList.toggle('combo-complete', combo.count === 99);
}
function resetCombo() {
  clearSpinCombo(combo); celebration = null; updateComboUI();
}
function celebrate(milestone, body) {
  celebration = createCelebration(milestone, body, reducedMotion);
  body.happy = 2;
  announce(`${t('comboCount', { count: milestone })}. ${t(`milestone${milestone}`)}`);
  tone(milestone === 99 ? 784 : 440 + milestone * 3, .35, 'sine', .025);
}

function frame(now) {
  if (document.hidden || !ctx) { animationId = 0; return; }
  const dt = lastTime ? Math.min((now - lastTime) / 1000, .05) : 1 / 60;
  lastTime = now; time += dt;
  ctx.clearRect(0, 0, width, height);
  const background = backgrounds.get(state.scene);
  if (background) cover(background);
  for (const body of bodies) {
    const previousAngle = body.angle;
    if (stepBody(body, dt, { width, floor }, state.softness, reducedMotion)) tone(190, .12, 'sine', .02);
    const previousCount = combo.count;
    const engaged = !!body.grip && Math.abs(body.grip.turnRate) > .45 && body.grip.bend > .25;
    const rotation = Math.abs(body.omega) > .35 ? angleDelta(body.angle, previousAngle) : 0;
    for (const milestone of stepSpinCombo(combo, rotation, dt, engaged)) celebrate(milestone, body);
    if (combo.count !== previousCount) {
      if (!combo.count) celebration = null;
      updateComboUI();
      if (combo.count === 1) announce(t('comboCount', { count: 1 }));
    }
    if (!body.grip && (state.mode !== 'squish' || pointer?.body !== body)) body.squashTarget = 0;
    if (!body.grip && (!pointer || pointer.body !== body || performance.now() - pointer.lastTime > 120)) { body.deformation.tx *= .8; body.deformation.ty *= .8; }
  }
  stepCelebration(celebration, dt, reducedMotion);
  if (celebration?.life === 0) { celebration = null; updateComboUI(); }
  if (bodies[0]) drawCelebration(ctx, celebration, bodies[0], reducedMotion, true);
  bodies.forEach(drawBody);
  if (bodies[0]) drawCelebration(ctx, celebration, bodies[0], reducedMotion);
  if (pointer?.body.grip) {
    const contact = gripWorldPoint(pointer.body);
    ctx.save(); ctx.globalAlpha = .45; ctx.strokeStyle = '#fffdf0'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(contact.x, contact.y, 5, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }
  for (const p of particles) { p.life -= dt; if (!reducedMotion) { p.x += p.vx * dt; p.y += p.vy * dt; } drawHeart(p); }
  particles = particles.filter(p => p.life > 0);
  animationId = requestAnimationFrame(frame);
}
function reset() {
  releasePointer(true); closePickers();
  const body = bodies[0];
  if (body) {
    Object.assign(body, createBody(body.id, width / 2, floor - body.size * .48, body.size));
    body.hitMask = art.get(body.id)?.hitMask;
  }
  particles = []; resetCombo(); announce(t('resetDone'));
}

function applyLanguage() {
  document.documentElement.lang = state.language;
  document.title = t('title');
  updateComboUI();
  $('meta[name="description"]').setAttribute('content', t('description'));
  $$('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  $$('[data-i18n-label]').forEach(el => el.setAttribute('aria-label', t(el.dataset.i18nLabel)));
  $$('[data-i18n-tooltip]').forEach(el => el.setAttribute('data-tooltip', t(el.dataset.i18nTooltip)));
  $$('.friend-card').forEach(el => { el.setAttribute('aria-label', t(el.dataset.character)); el.setAttribute('data-tooltip', t(el.dataset.character)); });
  $$('.scene-card').forEach(el => { el.setAttribute('aria-label', t(el.dataset.scene)); el.title = t(el.dataset.scene); });
  $$('.language-option').forEach(el => el.setAttribute('aria-pressed', String(el.dataset.language === state.language)));
  $('#character-button').setAttribute('aria-label', t('currentCharacter', { name: t(state.selected) }));
  $('#scene-button').setAttribute('aria-label', t('currentScene', { name: t(state.scene) }));
  $('#sound-button').setAttribute('aria-label', t(state.sound ? 'soundOff' : 'soundOn'));
  $('#sound-button').title = t(state.sound ? 'soundOff' : 'soundOn');
  $('#fullscreen-button').setAttribute('aria-label', t(document.fullscreenElement ? 'exitFullscreen' : 'fullscreen'));
  const softnessText = t(state.softness < .3 ? 'plush' : state.softness < .8 ? 'mochi' : 'marshmallow');
  $('#softness-label').textContent = softnessText; $('#softness').setAttribute('aria-valuetext', softnessText);
}

function bindUI() {
  $$('.friend-card').forEach(button => button.addEventListener('click', () => { selectFriend(button.dataset.character, true); closePickers(); $('#character-button').focus({ preventScroll: true }); }));
  $$('.tool').forEach(button => button.addEventListener('click', () => setMode(button.dataset.tool)));
  $('#scene-list').innerHTML = SCENES.map(scene => `<button class="scene-card" data-scene="${scene.id}" aria-pressed="false" aria-label="${scene.name}" title="${scene.name}"><img src="${scene.file}" alt="" width="140" height="95"></button>`).join('');
  $$('.scene-card').forEach(button => button.addEventListener('click', () => { setScene(button.dataset.scene, true); closePickers(); $('#scene-button').focus({ preventScroll: true }); }));
  for (const id of pickerIds) {
    const button = $(`#${id}-button`), panel = $(`#${id}-picker`);
    button.addEventListener('click', () => {
      releasePointer(true);
      const opening = panel.hidden;
      closePickers(); panel.hidden = !opening; button.setAttribute('aria-expanded', String(opening));
      if (opening) {
        // Keep every picker inside the viewport, including a 320px phone.
        panel.style.transform = '';
        const rect = panel.getBoundingClientRect();
        const shift = Math.max(0, 12 - rect.left) + Math.min(0, width - 12 - rect.right);
        panel.style.transform = `translateX(${shift}px)`;
        panel.querySelector('button, input')?.focus({ preventScroll: true });
      }
    });
  }
  document.addEventListener('pointerdown', event => {
    if (!event.target.closest('.popover-anchor')) closePickers();
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') { closePickers(true); releasePointer(true); } });
  const softness = $('#softness'); softness.value = String(Math.round(state.softness * 100));
  function updateSoftness() { state.softness = Number(softness.value) / 100; const text = t(state.softness < .3 ? 'plush' : state.softness < .8 ? 'mochi' : 'marshmallow'); $('#softness-label').textContent = text; softness.setAttribute('aria-valuetext', text); persist(); }
  softness.addEventListener('input', updateSoftness); updateSoftness();
  $('#reset-button').addEventListener('click', reset);
  $('#sound-button').addEventListener('click', async () => {
    try {
      if (!audioContext) { const Audio = window.AudioContext || window.webkitAudioContext; if (!Audio) throw new Error('Audio is unavailable'); audioContext = new Audio(); }
      await audioContext.resume(); state.sound = !state.sound;
      $('#sound-button').setAttribute('aria-pressed', String(state.sound));
      $('#sound-button').classList.toggle('muted', !state.sound);
      $('#sound-button').setAttribute('aria-label', t(state.sound ? 'soundOff' : 'soundOn'));
      $('#sound-button').title = t(state.sound ? 'soundOff' : 'soundOn');
      announce(t(state.sound ? 'soundEnabled' : 'soundDisabled')); tone(670);
    } catch { announce(t('soundError')); }
  });
  const stage = $('#stage');
  if (!stage.requestFullscreen) $('#fullscreen-button').hidden = true;
  $('#fullscreen-button').addEventListener('click', async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await stage.requestFullscreen(); }
    catch { announce(t('fullscreenError')); }
  });
  document.addEventListener('fullscreenchange', () => { $('#fullscreen-button').setAttribute('aria-label', t(document.fullscreenElement ? 'exitFullscreen' : 'fullscreen')); resize(); });
  for (const name of ['help']) {
    const dialog = $(`#${name}-dialog`);
    $(`#${name}-button`).addEventListener('click', () => { releasePointer(true); closePickers(); dialog.showModal(); });
    dialog.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => dialog.close()));
    dialog.addEventListener('click', event => { if (event.target === dialog) { const r = dialog.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close(); } });
  }
  canvas.addEventListener('pointerdown', press);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', event => { if (pointer?.id === event.pointerId) releasePointer(); });
  for (const event of ['pointercancel', 'lostpointercapture']) canvas.addEventListener(event, e => { if (pointer?.id === e.pointerId) releasePointer(true); });
  canvas.addEventListener('contextmenu', event => event.preventDefault());
  canvas.addEventListener('keydown', event => {
    if (!assetsReady || event.ctrlKey || event.metaKey || event.altKey) return;
    const body = bodies.find(b => b.id === state.selected);
    const key = event.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' ', 's', 'r', 'g', 'p', 'escape'].includes(key)) event.preventDefault(); else return;
    if (key === 'escape') { releasePointer(true); return; }
    if (key.startsWith('arrow')) {
      releasePointer(true);
      if (key === 'arrowleft') body.x = Math.max(body.size * .45, body.x - 18);
      if (key === 'arrowright') body.x = Math.min(width - body.size * .45, body.x + 18);
      if (key === 'arrowup') { body.y = Math.max(body.size * .53, body.y - 18); body.vy = reducedMotion ? 0 : -210; }
      if (key === 'arrowdown') { body.y = Math.min(floor - body.size * .48, body.y + 18); body.vy = 0; }
      return;
    }
    if (event.repeat) return;
    if (key === ' ') affection(body, true);
    if (key === 's') { setMode('squish'); body.squash = .22 + state.softness * .1; body.squashV = 0; affection(body, true); }
    if (key === 'r') { setMode('grab'); combo.armed = true; body.omega = reducedMotion ? 2 : 12; body.squeezeFace = 1.4; affection(body, true); }
    if (key === 'g' || key === 'p') setMode(key === 'g' ? 'grab' : 'pet');
  });
  window.addEventListener('blur', () => { releasePointer(true); resetCombo(); });
  motionQuery.addEventListener('change', event => { reducedMotion = event.matches; });
  document.addEventListener('visibilitychange', () => {
    releasePointer(true);
    if (document.hidden) { resetCombo(); cancelAnimationFrame(animationId); animationId = 0; audioContext?.suspend().catch(() => {}); }
    else { lastTime = 0; if (state.sound) audioContext?.resume().catch(() => {}); if (!animationId) animationId = requestAnimationFrame(frame); }
  });
  new ResizeObserver(resize).observe(stage);
  $$('.language-option').forEach(button => button.addEventListener('click', () => {
    state.language = normalizeLanguage(button.dataset.language); applyLanguage(); closePickers();
    $('#language-button').focus({ preventScroll: true }); announce(t('languageChanged')); persist();
  }));
  applyLanguage(); selectFriend(state.selected); setScene(state.scene);
}

async function start() {
  bindUI();
  if (!ctx) { $('#canvas-error').textContent = t('canvasError'); $('#canvas-error').hidden = false; return; }
  resize();
  try {
    const results = await Promise.allSettled([
      ...CHARACTERS.map(async friend => art.set(friend.id, prepareCharacter(await loadImage(`./assets/references/${friend.id}-transparent.png`), friend.id))),
      ...SCENES.map(async scene => backgrounds.set(scene.id, await loadImage(scene.file))),
    ]);
    const failures = results.filter(result => result.status === 'rejected');
    if (failures.length) throw failures[0].reason;
    for (const body of bodies) body.hitMask = art.get(body.id)?.hitMask;
    assetsReady = true; setScene(state.scene);
    if (!animationId) animationId = requestAnimationFrame(frame);
  } catch (error) {
    console.error('Could not prepare playground artwork:', error);
    $('#canvas-error').hidden = false;
    $('#canvas-error').textContent = t('loadError');
  }
}
start();
