const FULL_TURN = Math.PI * 2;
export const COMBO_LIMIT = 99;
export const COMBO_GRACE = 4;
export const MILESTONES = [3, 5, 10, 20, 30, 50, 75, 99];
export function createSpinCombo() {
  return { count: 0, rotation: 0, idle: 0, armed: false };
}
export function clearSpinCombo(combo) {
  Object.assign(combo, createSpinCombo());
}
// Signed progress makes a little back-and-forth wobble undo itself. A complete
// turn in either direction counts; a reversal never removes an earned turn.
export function stepSpinCombo(combo, delta, dt, engaged = false) {
  if (engaged) combo.armed = true;
  if (!combo.armed || dt <= 0) return [];
  if (Math.abs(delta) > dt * .35) {
    combo.idle = 0;
    combo.rotation += delta;
  } else combo.idle += dt;
  if (combo.idle >= COMBO_GRACE) { clearSpinCombo(combo); return []; }
  const milestones = [];
  while (Math.abs(combo.rotation) >= FULL_TURN - 1e-9 && combo.count < COMBO_LIMIT) {
    combo.rotation -= Math.sign(combo.rotation) * FULL_TURN;
    combo.count++;
    if (MILESTONES.includes(combo.count)) milestones.push(combo.count);
  }
  if (combo.count === COMBO_LIMIT) combo.rotation = 0;
  return milestones;
}
