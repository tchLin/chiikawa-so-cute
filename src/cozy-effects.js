import { MILESTONES } from './spin-combo.js';
const palettes = [
  ['#f8dda0', '#fff4cf'], ['#edb7bd', '#f6d6c9'], ['#f1c2cf', '#e7d9ab'],
  ['#e0e9b5', '#fff0b5'], ['#f0c3d0', '#d6dfb5'], ['#d4d4f0', '#f8e5b6'],
  ['#e0d7f1', '#c9e5e1', '#f6ddb3'], ['#f2c6ce', '#f4dfad', '#d2e5c6', '#c8dfed', '#dfcef1'],
];
const kinds = ['sparkle', 'heart', 'petal', 'mote', 'petal', 'mote', 'sparkle', 'heart'];
export function createCelebration(milestone, body, reduced = false, random = Math.random) {
  const tier = MILESTONES.indexOf(milestone);
  if (tier < 0) return null;
  const colors = palettes[tier], duration = milestone === 99 ? 5 : 3.2;
  const count = reduced ? 3 : 6 + tier * 4;
  return { milestone, tier, life: duration, duration, colors, particles: Array.from({ length: count }, (_, i) => {
    const a = i / count * Math.PI * 2 + random() * .2;
    const r = body.size * (.38 + random() * .22);
    return { x: body.x + Math.cos(a) * r, y: body.y + Math.sin(a) * r,
      vx: Math.cos(a) * (6 + random() * 10), vy: -10 - random() * 14,
      phase: random() * Math.PI * 2, size: 3 + random() * 4, color: colors[i % colors.length],
      kind: milestone === 99 ? ['heart', 'sparkle', 'petal'][i % 3] : kinds[tier] };
  }) };
}
export function stepCelebration(effect, dt, reduced) {
  if (!effect) return;
  effect.life = Math.max(0, effect.life - dt);
  if (!reduced) for (const p of effect.particles) { p.x += p.vx * dt; p.y += p.vy * dt; }
}
export function drawCelebration(ctx, effect, body, reduced, behind = false) {
  if (!effect || effect.life <= 0) return;
  const age = effect.duration - effect.life;
  const fade = Math.min(1, age / .35, effect.life / 1.2);
  ctx.save();
  if (behind) {
    // A translucent local glow, never a full-screen flash or camera shake.
    const radius = body.size * (.58 + (reduced ? 0 : Math.min(age, 1) * .1));
    for (let i = effect.colors.length - 1; i >= 0; i--) {
      ctx.globalAlpha = fade * .075;
      ctx.fillStyle = effect.colors[i];
      ctx.beginPath(); ctx.ellipse(body.x, body.y, radius * (1 + i * .13), radius * (1 + i * .13), 0, 0, Math.PI * 2); ctx.fill();
    }
  } else for (const p of effect.particles) {
    ctx.save(); ctx.globalAlpha = fade * .8;
    ctx.fillStyle = p.color;
    ctx.translate(p.x + (reduced ? 0 : Math.sin(age * 1.5 + p.phase) * 6), p.y);
    ctx.scale(p.size, p.size);
    ctx.beginPath();
    if (p.kind === 'heart') {
      ctx.moveTo(0, 1); ctx.bezierCurveTo(-2, -.1, -1.1, -1.7, 0, -.7); ctx.bezierCurveTo(1.1, -1.7, 2, -.1, 0, 1);
    } else if (p.kind === 'sparkle') {
      ctx.moveTo(0, -1.4); ctx.quadraticCurveTo(.2, -.2, 1, 0); ctx.quadraticCurveTo(.2, .2, 0, 1.4); ctx.quadraticCurveTo(-.2, .2, -1, 0); ctx.quadraticCurveTo(-.2, -.2, 0, -1.4);
    } else if (p.kind === 'petal') {
      ctx.ellipse(0, 0, .6, 1.2, p.phase + (reduced ? 0 : age * .2), 0, Math.PI * 2);
    } else ctx.arc(0, 0, .65, 0, Math.PI * 2);
    ctx.fill(); ctx.restore();
  }
  ctx.restore();
}
