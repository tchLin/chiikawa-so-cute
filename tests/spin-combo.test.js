import test from 'node:test';
import assert from 'node:assert/strict';
import { createSpinCombo, clearSpinCombo, stepSpinCombo, MILESTONES } from '../src/spin-combo.js';
import { createCelebration, stepCelebration, drawCelebration } from '../src/cozy-effects.js';
const turn = Math.PI * 2;
function spin(combo, rotations, direction = 1) {
  const events = [];
  for (let i = 0; i < rotations * 120; i++) events.push(...stepSpinCombo(combo, direction * turn / 120, 1 / 120, true));
  return events;
}
test('only full turns count; reversing a partial turn and small wobbles do not add a combo', () => {
  const combo = createSpinCombo();
  spin(combo, .75); assert.equal(combo.count, 0);
  spin(combo, .75, -1); assert.equal(combo.count, 0);
  for (let i = 0; i < 20; i++) { spin(combo, .25); spin(combo, .25, -1); }
  assert.equal(combo.count, 0);
  spin(combo, 1); assert.equal(combo.count, 1);
  spin(combo, 1, -1); assert.equal(combo.count, 2, 'completed turns in either direction count');
});
test('combo allows a short pause and coasting, then clears after four seconds at rest', () => {
  const combo = createSpinCombo(); spin(combo, 2);
  for (let i = 0; i < 180; i++) stepSpinCombo(combo, 0, 1 / 60);
  assert.equal(combo.count, 2);
  for (let i = 0; i < 120; i++) stepSpinCombo(combo, turn / 120, 1 / 120);
  assert.equal(combo.count, 3, 'release momentum can finish another turn');
  for (let i = 0; i < 250; i++) stepSpinCombo(combo, 0, 1 / 60);
  assert.deepEqual(combo, createSpinCombo());
});
test('all milestones fire exactly once and the combo caps at 99', () => {
  const combo = createSpinCombo();
  assert.deepEqual(spin(combo, 110), MILESTONES);
  assert.equal(combo.count, 99);
  assert.deepEqual(spin(combo, 10, -1), []);
  assert.equal(combo.count, 99);
  clearSpinCombo(combo); assert.deepEqual(spin(combo, 3), [3]);
});
test('unprompted gravity movement never starts a spin combo', () => {
  const combo = createSpinCombo();
  for (let i = 0; i < 480; i++) stepSpinCombo(combo, turn / 120, 1 / 120);
  assert.equal(combo.count, 0);
});
test('cozy effects stay bounded, expire, and remain still for reduced motion', () => {
  const body = { x: 150, y: 200, size: 200 };
  const ctx = new Proxy({}, { get: () => () => {} });
  for (const milestone of MILESTONES) {
    const effect = createCelebration(milestone, body, false, () => .5);
    assert.ok(effect.particles.length <= 34);
    stepCelebration(effect, .5, false);
    drawCelebration(ctx, effect, body, false, true); drawCelebration(ctx, effect, body, false);
    stepCelebration(effect, 6, false); assert.equal(effect.life, 0);
    const quiet = createCelebration(milestone, body, true, () => .5);
    const positions = quiet.particles.map(p => [p.x, p.y]);
    stepCelebration(quiet, .5, true);
    assert.equal(quiet.particles.length, 3);
    assert.deepEqual(quiet.particles.map(p => [p.x, p.y]), positions);
  }
});
