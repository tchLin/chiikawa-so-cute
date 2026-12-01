// Event-level smoke test with a minimal DOM surface. This checks application
// wiring without pretending to be a browser layout or visual test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { SCENES } from '../src/scenes.js';

class Element {
  constructor(dataset = {}) {
    this.dataset = dataset; this.listeners = new Map(); this.attributes = new Map();
    this.style = {}; this.value = ''; this.checked = false; this.textContent = ''; this.hidden = false;
    const classes = new Set();
    this.classList = { toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name), contains: name => classes.has(name) };
    this.children = new Map(); this.captures = new Set();
  }
  addEventListener(name, callback) { this.listeners.set(name, [...(this.listeners.get(name) || []), callback]); }
  emit(name, props = {}) { const event = { target: this, preventDefault() {}, ...props }; for (const callback of this.listeners.get(name) || []) callback(event); }
  setAttribute(name, value) { this.attributes.set(name, value); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  querySelector(name) { if (!this.children.has(name)) this.children.set(name, new Element()); return this.children.get(name); }
  querySelectorAll() { return []; }
  getBoundingClientRect() { return { width: 900, height: 560, left: 0, top: 0, right: 900, bottom: 560 }; }
  setPointerCapture(id) { this.captures.add(id); }
  hasPointerCapture(id) { return this.captures.has(id); }
  releasePointerCapture(id) { this.captures.delete(id); this.emit('lostpointercapture', { pointerId: id }); }
  focus() {}
  closest() { return null; }
  showModal() { this.open = true; }
  close() { this.open = false; }
}

test('the application loads and handles modes, pointer cancellation, scenes, and keyboard actions', async () => {
  const elements = new Map();
  const get = selector => { if (!elements.has(selector)) { const element = new Element(); element.hidden = selector.endsWith('-picker'); elements.set(selector, element); } return elements.get(selector); };
  const friends = ['chiikawa', 'hachiware', 'usagi'].map(character => new Element({ character }));
  const modes = ['grab', 'pet', 'squish'].map(tool => new Element({ tool }));
  const scenes = SCENES.map(scene => new Element({ scene: scene.id }));
  const languages = ['en', 'zh-Hant', 'zh-Hans'].map(language => new Element({ language }));
  let stored;
  const document = new Element();
  document.documentElement = new Element();
  document.querySelector = get;
  document.querySelectorAll = selector => ({ '.friend-card': friends, '.tool': modes, '.scene-card': scenes, '.language-option': languages })[selector] || [];
  document.hidden = false;
  let rendered = [], rotations = [];
  const ctx = new Proxy({}, { get: (_, name) => name === 'createRadialGradient' ? () => ({ addColorStop() {} }) : name === 'drawImage' ? image => rendered.push(image) : name === 'rotate' ? angle => rotations.push(angle) : () => {} });
  document.createElement = () => {
    const element = new Element();
    element.getContext = () => new Proxy({
      drawImage(image) { element.characterSource = image.src || image.characterSource; },
      stroke() { element.hasEyelids = true; },
      getImageData: () => ({ data: new Uint8ClampedArray(640 * 720 * 4).fill(255) }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
    return element;
  };
  const canvas = get('#play-canvas'); canvas.getContext = () => ctx;
  const tasks = new Map(); let taskId = 0; let now = 1000;
  const assigned = {
    document, navigator: { language: 'en-US' }, window: new Element(), devicePixelRatio: 2,
    localStorage: { getItem: () => '{invalid-json', setItem(key, value) { stored = JSON.parse(value); } },
    matchMedia: () => Object.assign(new Element(), { matches: false }),
    Image: class { constructor() { this.width = 640; this.height = 720; } async decode() {} },
    ResizeObserver: class { constructor(fn) { this.callback = fn; } observe() { this.callback(); } },
    requestAnimationFrame: fn => { const id = ++taskId; tasks.set(id, fn); return id; },
    cancelAnimationFrame: id => tasks.delete(id),
  };
  const originals = new Map(Object.keys(assigned).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(assigned)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const tick = () => { rendered = []; rotations = []; const current = [...tasks.values()]; tasks.clear(); now += 16.7; for (const task of current) task(now); };
  const down = () => canvas.emit('pointerdown', { button: 0, pointerId: 1, clientX: 450, clientY: 330 });
  try {
    await import('../src/app.js');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(tasks.size, 1, 'one animation loop after assets load');
    tick();
    assert.equal(get('#canvas-error').textContent, '');
    assert.equal(canvas.width, 1800);
    assert.equal(document.title, 'zenzen wakanai');
    assert.equal(get('#spin-combo').hidden, true);
    assert.equal(friends[0].getAttribute('aria-pressed'), 'true');

    modes[1].emit('click'); down();
    tick();
    assert.equal(new Set(rendered.filter(image => image.characterSource).map(image => image.characterSource)).size, 1, 'only one character is rendered');
    assert.equal(canvas.hasPointerCapture(1), true);
    canvas.emit('pointercancel', { pointerId: 1 });
    assert.equal(canvas.hasPointerCapture(1), false);

    for (const mode of modes) {
      get('#reset-button').emit('click'); mode.emit('click'); down();
      canvas.emit('pointermove', { pointerId: 1, clientX: 290, clientY: 240 });
      tick();
      canvas.emit('pointerup', { pointerId: 1 }); tick();
      assert.equal(canvas.hasPointerCapture(1), false);
      assert.equal(mode.getAttribute('aria-pressed'), 'true');
    }

    friends[2].emit('click');
    assert.equal(friends[2].getAttribute('aria-pressed'), 'true');
    canvas.emit('keydown', { key: ' ', repeat: false });
    tick();
    assert.deepEqual([...new Set(rendered.filter(image => image.characterSource).map(image => image.characterSource))], ['./assets/references/usagi-transparent.png']);
    assert.match(get('#announcement').textContent, /Usagi is happy/);
    for (const key of ['s', 'r', 'g', 'p', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Escape']) { canvas.emit('keydown', { key }); tick(); }

    // Actual pointer-event path, crossing the +/-pi seam twice.
    get('#reset-button').emit('click'); modes[0].emit('click');
    const size = 560 * .44, centerY = 560 * .79 - size * .48;
    canvas.emit('pointerdown', { button: 0, pointerId: 1, clientX: 510, clientY: centerY });
    for (let i = 1; i <= 360; i++) {
      const angle = i / 360 * Math.PI * 4;
      canvas.emit('pointermove', { pointerId: 1, clientX: 450 + Math.cos(angle) * 60, clientY: centerY + Math.sin(angle) * 60 });
      tick();
    }
    assert.equal(get('#spin-combo').hidden, false);
    assert.ok(Number(get('#combo-count').textContent) >= 1, 'real pointer circles update the combo');
    assert.ok(rotations[0] > Math.PI * 3.5, 'pointer circles produce multiple rotations');
    assert.ok(rendered.some(image => image.hasEyelids), 'fast spin renders the squeezed-eye expression');
    canvas.emit('pointerup', { pointerId: 1 });
    assert.equal(get('#spin-combo').hidden, true, 'letting go hides the combo immediately');
    assert.equal(get('#combo-count').textContent, '0');
    const releasedAngle = rotations[0]; tick();
    assert.ok(rotations[0] > releasedAngle, 'spin continues on release');
    for (let i = 0; i < 60; i++) tick();
    assert.equal(get('#combo-count').textContent, '0', 'coasting cannot rebuild the combo');
    get('#reset-button').emit('click'); tick();
    assert.equal(get('#spin-combo').hidden, true, 'reset clears the combo');
    assert.ok(rendered.every(image => !image.hasEyelids), 'normal eyes return at rest');

    for (const [index, scene] of scenes.entries()) {
      scene.emit('click');
      assert.match(get('#scene-button').getAttribute('aria-label'), new RegExp(SCENES[index].name));
      assert.equal(scene.getAttribute('aria-pressed'), 'true');
      tick();
    }
    get('#character-button').emit('click');
    assert.equal(get('#character-picker').hidden, false);
    get('#scene-button').emit('click');
    assert.equal(get('#character-picker').hidden, true);
    assert.equal(get('#scene-picker').hidden, false);
    document.emit('keydown', { key: 'Escape' });
    assert.equal(get('#scene-picker').hidden, true);
    assert.equal(get('#scene-button').getAttribute('aria-expanded'), 'false');
    // Switching friends while holding must cancel pointer capture cleanly.
    get('#reset-button').emit('click'); modes[0].emit('click'); down();
    assert.equal(canvas.hasPointerCapture(1), true);
    friends[0].emit('click');
    assert.equal(canvas.hasPointerCapture(1), false);
    tick();
    assert.deepEqual([...new Set(rendered.filter(image => image.characterSource).map(image => image.characterSource))], ['./assets/references/chiikawa-transparent.png']);
    get('#softness').value = '100'; get('#softness').emit('input');
    assert.equal(get('#softness').getAttribute('aria-valuetext'), 'Marshmallow');
    for (const [index, expected] of [[1, '棉花糖般柔軟'], [2, '棉花糖般柔软']]) {
      get('#language-button').emit('click');
      assert.equal(get('#language-picker').hidden, false);
      languages[index].emit('click');
      assert.equal(document.documentElement.lang, languages[index].dataset.language);
      assert.equal(document.title, '尖尖哇嘎奈');
      assert.equal(get('#language-picker').hidden, true);
      assert.equal(get('#softness').getAttribute('aria-valuetext'), expected);
      assert.match(get('#scene-button').getAttribute('aria-label'), /草原/);
      assert.equal(friends[1].getAttribute('aria-label'), index === 1 ? '小八貓' : '小八猫');
      canvas.emit('keydown', { key: ' ' });
      assert.match(get('#announcement').textContent, /吉伊卡哇很[開开]心/);
    }
    await new Promise(resolve => setTimeout(resolve, 230));
    assert.equal(stored.language, 'zh-Hans');
    languages[0].emit('click');
    assert.equal(document.title, 'zenzen wakanai');
    get('#help-button').emit('click'); assert.equal(get('#help-dialog').open, true);
    document.hidden = true; document.emit('visibilitychange');
    assert.equal(tasks.size, 0);
    document.hidden = false; document.emit('visibilitychange');
    assert.equal(tasks.size, 1);
    tick();
  } finally {
    // Let the debounced persistence finish before restoring browser globals.
    await new Promise(resolve => setTimeout(resolve, 230));
    for (const [key, descriptor] of originals) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; }
  }
});

test('the site references local assets and ships five attributed anime scenes', async () => {
  const root = new URL('../', import.meta.url);
  const html = await readFile(new URL('index.html', root), 'utf8');
  const css = await readFile(new URL('style.css', root), 'utf8');
  const paths = [...html.matchAll(/(?:src|href)="\.\/([^"]+)"/g), ...css.matchAll(/url\('\.\/([^']+)'\)/g)].map(match => match[1]);
  for (const path of paths) { const info = await stat(new URL(path, root)); assert.ok(info.isFile(), path); }
  const sources = JSON.parse(await readFile(new URL('assets/sources.json', root), 'utf8'));
  for (const scene of SCENES) {
    const source = sources.scenes.find(source => source.id === scene.id);
    assert.ok(source, `${scene.id} has provenance`);
    assert.equal(source.episode, scene.episode);
    assert.ok((await stat(new URL(source.file, root))).size > 1000);
    const deliverySize = (await stat(new URL(scene.file, root))).size;
    assert.ok(deliverySize > 1000 && deliverySize < 180000, 'clean scene stays within the phone delivery budget');
    assert.ok((await stat(new URL(scene.thumbnail, root))).size < 15000, 'picker uses a small thumbnail');
  }
});
