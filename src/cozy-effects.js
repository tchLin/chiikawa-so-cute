import { MILESTONES } from './spin-combo.js';
const palettes = [
  ['#efbc63', '#ffe5a0'], ['#ea9dad', '#f2bdad'], ['#f1c2cf', '#e7d9ab'],
  ['#e0e9b5', '#fff0b5'], ['#f0c3d0', '#d6dfb5'], ['#d4d4f0', '#f8e5b6'],
  ['#e0d7f1', '#c9e5e1', '#f6ddb3'], ['#f2c6ce', '#f4dfad', '#d2e5c6', '#c8dfed', '#dfcef1'],
];
const kinds = ['sparkle', 'heart', 'petal', 'mote', 'petal', 'mote', 'sparkle', 'heart'];
export function createCelebration(milestone, body, reduced = false, random = Math.random) {
  const tier = MILESTONES.indexOf(milestone);
  if (tier < 0) return null;
  const colors = palettes[tier], duration = milestone === 99 ? 5 : 3.2;
  const count = reduced ? 5 : 16 + tier * 6;
  return { milestone, tier, life: duration, duration, colors, particles: Array.from({ length: count }, (_, i) => {
    const a = i / count * Math.PI * 2 + random() * .2;
    const r = body.size * (.4 + random() * .18);
    return { x: body.x + Math.cos(a) * r, y: body.y + Math.sin(a) * r,
      vx: Math.cos(a) * (28 + random() * 30), vy: Math.sin(a) * (22 + random() * 24) - 20,
      phase: random() * Math.PI * 2, size: (7 + random() * 6 + tier * .4) * Math.min(1.25, body.size / 200), color: colors[i % colors.length],
      kind: milestone === 99 ? ['heart', 'sparkle', 'petal'][i % 3] : kinds[tier] };
  }) };
}
export function stepCelebration(effect, dt, reduced) {
  if (!effect) return;
  effect.life = Math.max(0, effect.life - dt);
  if (!reduced) for (const p of effect.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx *= Math.exp(-.9 * dt);
    p.vy += (-18 - p.vy) * (1 - Math.exp(-1.2 * dt));
  }
}
export function drawCelebration(ctx, effect, body, reduced, behind = false) {
  if (!effect || effect.life <= 0) return;
  const age = effect.duration - effect.life;
  const fade = Math.min(1, age / .18, effect.life / 1.2);
  ctx.save();
  if (behind) {
    // A translucent local glow, never a full-screen flash or camera shake.
    const radius = body.size * (.58 + (reduced ? 0 : Math.min(age, 1) * .1));
    const glow = ctx.createRadialGradient(body.x, body.y, body.size * .2, body.x, body.y, radius * 1.45);
    glow.addColorStop(0, effect.colors[0] + '90');
    glow.addColorStop(.55, effect.colors[effect.colors.length - 1] + '50');
    glow.addColorStop(1, effect.colors[0] + '00');
    ctx.globalAlpha = fade * .65; ctx.fillStyle = glow;
    ctx.fillRect(body.x - radius * 1.45, body.y - radius * 1.45, radius * 2.9, radius * 2.9);
    // A soft expanding ripple makes each milestone readable at a glance.
    const ripple = reduced ? .25 : Math.min(age / 1.6, 1);
    ctx.globalAlpha = fade * (reduced ? .25 : (1 - ripple) * .6);
    ctx.strokeStyle = effect.colors[0]; ctx.lineWidth = 3 + effect.tier * .35;
    ctx.beginPath(); ctx.arc(body.x, body.y, body.size * (.54 + ripple * .5), 0, Math.PI * 2); ctx.stroke();
  } else for (const p of effect.particles) {
    ctx.save(); ctx.globalAlpha = fade * .95;
    ctx.fillStyle = p.color;
    ctx.translate(p.x + (reduced ? 0 : Math.sin(age * 1.5 + p.phase) * 6), p.y);
    const bloom = reduced ? 1 : .7 + .3 * Math.min(age / .25, 1);
    ctx.scale(p.size * bloom, p.size * bloom);
    ctx.beginPath();
    if (p.kind === 'heart') {
      ctx.moveTo(0, 1); ctx.bezierCurveTo(-2, -.1, -1.1, -1.7, 0, -.7); ctx.bezierCurveTo(1.1, -1.7, 2, -.1, 0, 1);
    } else if (p.kind === 'sparkle') {
      ctx.moveTo(0, -1.4); ctx.quadraticCurveTo(.2, -.2, 1, 0); ctx.quadraticCurveTo(.2, .2, 0, 1.4); ctx.quadraticCurveTo(-.2, .2, -1, 0); ctx.quadraticCurveTo(-.2, -.2, 0, -1.4);
    } else if (p.kind === 'petal') {
      ctx.ellipse(0, 0, .6, 1.2, p.phase + (reduced ? 0 : age * .2), 0, Math.PI * 2);
    } else ctx.arc(0, 0, .65, 0, Math.PI * 2);
    ctx.closePath();
    ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 1.4 / p.size; ctx.stroke();
    ctx.fill(); ctx.restore();
  }
  ctx.restore();
}
