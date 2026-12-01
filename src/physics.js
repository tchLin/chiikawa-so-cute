import { createSoftMesh, stepSoftMesh, sampleDeformation } from './soft-mesh.js';
export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
export const TAU = Math.PI * 2;
export const angleDelta = (next, prev) => Math.atan2(Math.sin(next - prev), Math.cos(next - prev));

export function createBody(id, x, y, size = 190) {
  return { id, x, y, vx: 0, vy: 0, angle: 0, omega: 0, size, squash: 0, squashV: 0, squashTarget: 0, happy: 0, surprised: 0, squeezeFace: 0, held: false, grip: null, deformation: { x: .5, y: .5, dx: 0, dy: 0, vx: 0, vy: 0, tx: 0, ty: 0, mesh: createSoftMesh() } };
}

export function beginPinch(body, point) {
  const local = localPoint(body, point);
  body.grip = { local, x: point.x, y: point.y, targetX: point.x, targetY: point.y,
    vx: 0, vy: 0, flowX: 0, flowY: 0, turnRate: 0, bend: 0 };
  body.held = true;
  body.vx = 0; body.vy = 0;
  // An exactly centered foot grip is an unstable upside-down pendulum. A tiny
  // deterministic nudge lets gravity tip it instead of balancing forever.
  if (local.y > body.size * .16 && Math.abs(local.x) < body.size * .025) body.omega += .12;
  Object.assign(body.deformation, { x: local.x / body.size + .5, y: local.y / (body.size * 1.125) + .5 });
  return body.grip;
}

export function movePinch(body, point) {
  const grip = body.grip;
  if (!grip) return;
  grip.targetX = point.x; grip.targetY = point.y;
}

export function endPinch(body, cancelled = false, reducedMotion = false) {
  const grip = body.grip;
  if (!grip) return;
  // The center keeps both the hand's velocity and the pendulum's tangential
  // velocity. No stale pointer-event velocity is replayed after a long hold.
  const rx = body.x - grip.x, ry = body.y - grip.y;
  body.vx = cancelled || reducedMotion ? 0 : clamp(grip.vx - body.omega * ry, -1600, 1600);
  body.vy = cancelled || reducedMotion ? 0 : clamp(grip.vy + body.omega * rx, -1600, 1600);
  if (cancelled || reducedMotion) body.omega = 0;
  body.grip = null; body.held = false; body.squashTarget = 0;
  body.deformation.tx = 0; body.deformation.ty = 0;
}

function stepPinch(body, h, softness, reduced) {
  const grip = body.grip;
  // Read the hand's movement once per physics step, not per pointer event.
  // This keeps subpixel moves and high-polling-rate devices just as responsive.
  const follow = 1 - Math.exp(-60 * h);
  const dx = (grip.targetX - grip.x) * follow, dy = (grip.targetY - grip.y) * follow;
  grip.vx = dx / h; grip.vy = dy / h;
  // Surface wobble must not feed back as hand torque, especially at the center.
  // The visible contact is attached separately after the soft mesh is stepped.
  const lx = grip.local.x * (1 + body.squash), ly = grip.local.y * (1 - body.squash * .7);
  const cos = Math.cos(body.angle), sin = Math.sin(body.angle);
  const rx = lx * cos - ly * sin, ry = lx * sin + ly * cos;
  const radiusSquared = rx * rx + ry * ry;
  // Tangential motion turns the body; radial motion carries it. The lever arm
  // travels with the character, so a drag can become a circle anywhere.
  // Regularize short levers so a center grab cannot amplify tiny hand jitters.
  const flow = 1 - Math.exp(-35 * h);
  const oldX = grip.flowX, oldY = grip.flowY;
  grip.flowX += (grip.vx - grip.flowX) * flow;
  grip.flowY += (grip.vy - grip.flowY) * flow;
  const speed = Math.hypot(grip.flowX, grip.flowY);
  const handTurn = (rx * grip.flowY - ry * grip.flowX) / (radiusSquared + body.size ** 2 * .0025);
  // The direction of a curved stroke rotates even when its circle is smaller
  // than the grabbed limb's lever arm. Blend that turning rate in continuously
  // so small circles don't stall or speed up and slow down every half-turn.
  // The cross product gives zero for a straight reversal (no spurious pi flip).
  const sine = (oldX * grip.flowY - oldY * grip.flowX)
    / Math.max(Math.hypot(oldX, oldY) * speed, (body.size * .04) ** 2);
  const turn = Math.asin(clamp(sine, -1, 1)) / h;
  grip.turnRate += (clamp(turn, -22, 22) - grip.turnRate) * flow;
  const curvature = Math.abs(grip.turnRate) * Math.max(Math.sqrt(radiusSquared), body.size * .1) / Math.max(speed, body.size * .04);
  const bend = clamp((curvature - .15) / .5, 0, 1);
  grip.bend += (bend * bend * (3 - 2 * bend) - grip.bend) * flow;
  const steering = handTurn + (grip.turnRate - handTurn) * grip.bend;
  const control = 1 - Math.exp(-speed / (body.size * .06));
  const gravity = reduced ? 950 : 1450;
  const inertia = body.size ** 2 * .065 + radiusSquared;
  const torque = -rx * gravity / inertia;
  const previousOmega = body.omega;
  body.omega += torque * (1 - control) * h;
  // One continuous controller, with no gesture threshold, fixed orbit center,
  // accumulated rotation target, or timeout that can suddenly change modes.
  const response = (reduced ? 24 : 42) * control;
  body.omega += (clamp(steering, -22, 22) - body.omega) * (1 - Math.exp(-response * h));
  body.omega *= Math.exp(-(reduced ? 7 : 1.1 + (1 - softness)) * (1 - control) * h);
  const accelerationLimit = reduced ? 30 : 70;
  body.omega = clamp(previousOmega + clamp(body.omega - previousOmega, -accelerationLimit * h, accelerationLimit * h), -22, 22);
  body.angle += body.omega * h;
  grip.x += dx; grip.y += dy;
  // Softer material sags below the contact, with additional stretch during a
  // fast swing. The contact itself stays attached after all deformations.
  const load = body.size * (reduced ? .018 : .025 + softness * .07)
    + (reduced ? 0 : Math.min(body.size * .07, body.omega ** 2 * Math.sqrt(radiusSquared) * .0015));
  body.deformation.tx = -Math.sin(body.angle) * load;
  body.deformation.ty = -Math.cos(body.angle) * load;
  body.squashTarget = -(reduced ? .025 : .04 + softness * .075);
  if (Math.abs(body.omega) > 2.6 || (Math.abs(grip.turnRate) > .7 && grip.bend > .35 && speed > body.size * .04)) body.squeezeFace = .45;
}

export function gripWorldPoint(body) {
  if (!body.grip) return null;
  const local = body.grip.local;
  const offset = sampleDeformation(body.deformation, local.x / body.size + .5, local.y / (body.size * 1.125) + .5);
  const x = (local.x + offset.x) * (1 + body.squash);
  const y = (local.y + offset.y) * (1 - body.squash * .7);
  const cos = Math.cos(body.angle), sin = Math.sin(body.angle);
  return { x: body.x + x * cos - y * sin, y: body.y + x * sin + y * cos };
}

function attachPinch(body) {
  const point = gripWorldPoint(body);
  body.x += body.grip.x - point.x;
  body.y += body.grip.y - point.y;
}

export function stepBody(body, dt, bounds, softness = .85, reducedMotion = false) {
  // Substeps keep spring and collision integration stable at low frame rates.
  dt = clamp(dt, 0, .05);
  if (!dt) return false;
  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / steps;
  let landed = false;
  for (let i = 0; i < steps; i++) {
    if (body.held && body.grip) stepPinch(body, h, softness, reducedMotion);
    const stiffness = 130 - softness * 85;
    const damping = reducedMotion ? 25 : 5.8;
    body.squashV += ((body.squashTarget - body.squash) * stiffness - body.squashV * damping) * h;
    body.squash = clamp(body.squash + body.squashV * h, -.42, .52);
    for (const [p, v, target] of [['dx', 'vx', 'tx'], ['dy', 'vy', 'ty']]) {
      const d = body.deformation;
      d[v] += ((d[target] - d[p]) * stiffness - d[v] * (reducedMotion ? 28 : 7.5)) * h;
      d[p] = clamp(d[p] + d[v] * h, -body.size * .3, body.size * .3);
    }
    stepSoftMesh(body.deformation, body.size, h, softness, reducedMotion);
    if (body.held && body.grip) attachPinch(body);
    if (!body.held) {
      body.vy += 1250 * h;
      body.vx *= Math.exp(-2.3 * h);
      body.x += body.vx * h;
      body.y += body.vy * h;
      const floor = bounds.floor - body.size * .48;
      if (body.y >= floor) {
        body.y = floor;
        if (body.vy > 85 && !reducedMotion) {
          landed = true;
          body.squashV += Math.min(body.vy / 145, 6);
          body.vy *= -(0.29 + softness * .2);
        } else body.vy = 0;
      }
      const margin = body.size * .45;
      if (body.x < margin || body.x > bounds.width - margin) {
        body.x = clamp(body.x, margin, bounds.width - margin);
        body.vx *= -.6;
      }
      if (body.y < body.size * .52) { body.y = body.size * .52; body.vy = Math.max(0, body.vy); }
      body.angle += body.omega * h;
      body.omega *= Math.exp(-(reducedMotion ? 12 : 2.2) * h);
      if (Math.abs(body.omega) < .35 && body.y >= floor - .5) {
        // Relax to the nearest upright orientation after a spin, including >360°.
        const target = Math.round(body.angle / TAU) * TAU;
        body.angle += (target - body.angle) * (1 - Math.exp(-7 * h));
        if (Math.abs(target - body.angle) < .001) body.angle = 0;
      }
    }
  }
  body.happy = Math.max(0, body.happy - dt);
  body.surprised = Math.max(0, body.surprised - dt);
  body.squeezeFace = Math.max(0, body.squeezeFace - dt);
  return landed;
}

export function resolveCollision(a, b, reducedMotion = false) {
  if (a.held || b.held) return;
  const dx = b.x - a.x, dy = b.y - a.y;
  const distance = Math.hypot(dx, dy);
  const minDistance = (a.size + b.size) * .33;
  if (distance >= minDistance) return;
  const nx = distance > .001 ? dx / distance : 1;
  const ny = distance > .001 ? dy / distance : 0;
  const overlap = (minDistance - distance) / 2;
  a.x -= nx * overlap; a.y -= ny * overlap;
  b.x += nx * overlap; b.y += ny * overlap;
  const relative = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (relative < 0) {
    const impulse = -relative * (reducedMotion ? .5 : .75);
    a.vx -= impulse * nx; a.vy -= impulse * ny;
    b.vx += impulse * nx; b.vy += impulse * ny;
    if (!reducedMotion) { a.squashV += Math.min(impulse / 220, 2); b.squashV += Math.min(impulse / 220, 2); }
  }
}

export function localPoint(body, point) {
  const dx = point.x - body.x, dy = point.y - body.y;
  const cos = Math.cos(body.angle), sin = Math.sin(body.angle);
  const rawX = (dx * cos + dy * sin) / (1 + body.squash);
  const rawY = (-dx * sin + dy * cos) / (1 - body.squash * .7);
  let x = rawX, y = rawY;
  const d = body.deformation;
  // Invert the same local warp used by the rendering mesh. A stretchy foot
  // remains clickable at its visible position, including just after release.
  for (let i = 0; i < 9 && (d.mesh?.active || Math.abs(d.dx) + Math.abs(d.dy) > .15); i++) {
    const u = x / body.size + .5, v = y / (body.size * 1.125) + .5;
    const offset = sampleDeformation(d, u, v);
    x = rawX - offset.x; y = rawY - offset.y;
  }
  return { x, y };
}

export function hitTest(body, point) {
  const p = localPoint(body, point);
  if (body.hitMask) {
    const mask = body.hitMask;
    const x = Math.floor((p.x / body.size + .5) * mask.width);
    const y = Math.floor((p.y / (body.size * 1.125) + .5) * mask.height);
    if (x < 0 || y < 0 || x >= mask.width || y >= mask.height) return false;
    return mask.alpha[y * mask.width + x] > 32;
  }
  // Elliptical body plus separate ears avoids grabbing empty sprite corners.
  const y = p.y - body.size * .095;
  if ((p.x / (body.size * .37)) ** 2 + (y / (body.size * .34)) ** 2 < 1) return true;
  const earY = body.id === 'usagi' ? -.31 : -.22;
  const earHeight = body.id === 'usagi' ? .19 : .10;
  return [-1, 1].some(sign => ((p.x - sign * body.size * .13) / (body.size * .07)) ** 2 + ((p.y - body.size * earY) / (body.size * earHeight)) ** 2 < 1);
}
