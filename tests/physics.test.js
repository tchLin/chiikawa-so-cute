import test from 'node:test';
import assert from 'node:assert/strict';
import { createBody, stepBody, resolveCollision, hitTest, angleDelta, beginPinch, movePinch, endPinch, gripWorldPoint } from '../src/physics.js';

const bounds = { width: 900, floor: 420 };
function simulate(body, seconds, dt = 1 / 60, softness = .65, reduced = false) {
  for (let t = 0; t < seconds; t += dt) stepBody(body, dt, bounds, softness, reduced);
}
test('a thrown friend bounces, stays in bounds, and comes to rest', () => {
  const body = createBody('chiikawa', 120, 110, 200);
  body.vx = 1300; body.vy = -800;
  simulate(body, 12);
  assert.ok(body.x >= 84 && body.x <= 816);
  assert.ok(Math.abs(body.y - 324) < .01);
  assert.ok(Math.abs(body.vx) < .01);
  assert.equal(body.vy, 0);
});
test('spring deformations settle at every softness, including slow frames', () => {
  for (const softness of [0, .65, 1]) for (const dt of [1 / 120, 1 / 30, .05]) {
    const body = createBody('hachiware', 450, 324, 200);
    body.squash = .4; body.squashV = -4;
    body.deformation.dx = 35; body.deformation.dy = -30;
    simulate(body, 8, dt, softness);
    assert.ok(Math.abs(body.squash) < .001);
    assert.ok(Math.abs(body.deformation.dx) < .001);
    assert.ok(Math.abs(body.deformation.dy) < .001);
  }
});
test('reduced motion drops settle without bouncing', () => {
  const body = createBody('usagi', 450, 110, 200);
  let bounced = false;
  for (let i = 0; i < 180; i++) { stepBody(body, 1 / 60, bounds, 1, true); if (body.vy < 0) bounced = true; }
  assert.equal(bounced, false);
  assert.equal(body.y, 324);
});
test('held friends are not pulled by gravity or collision response', () => {
  const body = createBody('chiikawa', 200, 150, 200); body.held = true;
  simulate(body, 1);
  assert.equal(body.y, 150);
  const other = createBody('usagi', 201, 150, 200);
  resolveCollision(body, other);
  assert.equal(body.x, 200);
  assert.equal(other.x, 201);
});
test('overlapping characters separate without NaN, including identical centers', () => {
  for (const x of [400, 430]) {
    const a = createBody('chiikawa', 400, 300, 200), b = createBody('usagi', x, 300, 200);
    a.vx = 100; b.vx = -100;
    resolveCollision(a, b);
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 132 - .001);
    assert.ok(Number.isFinite(a.vx) && Number.isFinite(b.vx));
    assert.ok(a.vx < 100 && b.vx > -100);
  }
});
test('spin wraparound takes the short path and eventually becomes upright', () => {
  assert.ok(Math.abs(angleDelta(-Math.PI + .01, Math.PI - .01) - .02) < .0001);
  const body = createBody('usagi', 450, 324, 200); body.omega = 14;
  simulate(body, 12);
  assert.ok(Math.abs(body.angle) < .001);
});
test('hit testing follows rotated art and includes Usagi’s long ears', () => {
  const body = createBody('usagi', 300, 240, 200);
  assert.equal(hitTest(body, { x: 300, y: 260 }), true);
  assert.equal(hitTest(body, { x: 274, y: 178 }), true);
  assert.equal(hitTest(body, { x: 200, y: 140 }), false);
  body.angle = Math.PI / 2;
  assert.equal(hitTest(body, { x: 362, y: 214 }), true);
});

test('official sprite alpha masks reject transparent corners', () => {
  const body = createBody('chiikawa', 300, 240, 200);
  const alpha = new Uint8Array(16);
  alpha[10] = 255;
  body.hitMask = { width: 4, height: 4, alpha };
  assert.equal(hitTest(body, { x: 300, y: 240 }), true);
  assert.equal(hitTest(body, { x: 375, y: 240 }), false);
  assert.equal(hitTest(body, { x: 500, y: 240 }), false);
});

test('a foot pinch keeps the contact fixed while gravity turns the head downward', () => {
  for (const dt of [1 / 120, 1 / 60, 1 / 30, .05]) {
    const body = createBody('chiikawa', 450, 220, 200);
    beginPinch(body, { x: 450, y: 310 });
    for (let t = 0; t < 12; t += dt) {
      stepBody(body, dt, bounds, .85);
      const contact = gripWorldPoint(body);
      assert.ok(Math.hypot(contact.x - 450, contact.y - 310) < .00001);
    }
    assert.ok(body.y > 400, 'body hangs below the pinched foot');
    assert.ok(Math.cos(body.angle) < -.98, 'character is upside down');
  }
});

test('a head pinch hangs upright and softer material stretches farther', () => {
  const result = [];
  for (const softness of [0, 1]) {
    const body = createBody('usagi', 450, 220, 200);
    beginPinch(body, { x: 450, y: 150 });
    simulate(body, 6, 1 / 60, softness);
    assert.ok(Math.abs(body.angle) < .01);
    result.push(body.y);
  }
  assert.ok(result[1] > result[0] + 10);
});

test('circular spin input completes multiple turns without wrapping or detaching', () => {
  const body = createBody('hachiware', 450, 260, 200);
  const grip = beginPinch(body, { x: 510, y: 260 });
  for (let i = 0; i < 600; i++) {
    const angle = i / 600 * Math.PI * 6;
    movePinch(body, { x: 450 + Math.cos(angle) * 60, y: 260 + Math.sin(angle) * 60 });
    stepBody(body, 1 / 120, bounds, .85);
    const p = gripWorldPoint(body);
    assert.ok(Math.hypot(p.x - grip.x, p.y - grip.y) < .00001);
  }
  assert.ok(body.angle > Math.PI * 5.5);
  assert.ok(body.omega > 2);
  endPinch(body);
  assert.equal(body.held, false);
  assert.equal(body.grip, null);
  assert.ok(Math.abs(body.omega) > 2, 'release preserves spin');
});

test('moving a pinched limb causes a swing, and cancellation safely releases it', () => {
  const body = createBody('chiikawa', 450, 240, 200);
  beginPinch(body, { x: 450, y: 160 });
  movePinch(body, { x: 650, y: 160 });
  simulate(body, .4);
  assert.ok(Math.abs(body.angle) > .1);
  assert.ok(body.x > 450);
  endPinch(body, true);
  assert.equal(body.held, false);
  assert.equal(body.grip, null);
  assert.equal(body.vx, 0);
  assert.equal(body.vy, 0);
  assert.equal(body.omega, 0);
});

test('a zero-duration pinch update stays finite', () => {
  const body = createBody('chiikawa', 450, 240, 200);
  beginPinch(body, { x: 450, y: 160 });
  stepBody(body, 0, bounds);
  assert.ok([body.x, body.y, body.angle].every(Number.isFinite));
});

test('picking follows a visibly stretched part of the sprite', () => {
  const body = createBody('chiikawa', 300, 240, 200);
  const alpha = new Uint8Array(100 * 100);
  alpha.fill(255, 50 * 100 + 49, 50 * 100 + 52);
  body.hitMask = { width: 100, height: 100, alpha };
  Object.assign(body.deformation, { x: .5, y: .5, dx: 25, dy: 0 });
  assert.equal(hitTest(body, { x: 325, y: 240 }), true);
  assert.equal(hitTest(body, { x: 300, y: 240 }), false);
});

test('circles still spin after a long drag and a pause, in either direction', () => {
  for (const direction of [-1, 1]) {
    const body = createBody('chiikawa', 450, 260, 200);
    const grip = beginPinch(body, { x: 510, y: 260 });
    for (let i = 1; i <= 120; i++) {
      movePinch(body, { x: 510 + i * 2.5, y: 260 }); stepBody(body, 1 / 120, bounds);
    }
    simulate(body, .5);
    const start = body.angle;
    for (let i = 1; i <= 360; i++) {
      const a = direction * i / 360 * Math.PI * 4;
      movePinch(body, { x: 750 + Math.cos(a) * 60, y: 260 + Math.sin(a) * 60 });
      stepBody(body, 1 / 120, bounds);
      const p = gripWorldPoint(body);
      assert.ok(Math.hypot(p.x - grip.x, p.y - grip.y) < .00001);
    }
    assert.ok(direction * (body.angle - start) > Math.PI * 3.5, 'two circles still give nearly two turns');
    // A pause returns smoothly to a dangle without an arbitrary mode timeout.
    let previous = body.omega;
    for (let i = 0; i < 60; i++) {
      stepBody(body, 1 / 120, bounds);
      assert.ok(Math.abs(body.omega - previous) < .6, 'no sudden speed change when pausing');
      previous = body.omega;
    }
    simulate(body, 12);
    assert.ok(body.y > grip.y, 'body settles below the held spot');
    assert.ok(Math.abs(body.omega) < .05);
  }
});

test('small circles rotate steadily instead of stalling every half-turn', () => {
  for (const radius of [20, 30, 60]) for (const direction of [-1, 1]) {
    const body = createBody('chiikawa', 450, 260, 200);
    beginPinch(body, { x: 510, y: 260 });
    const rate = direction * Math.PI * 4 / 3;
    const speeds = [];
    for (let i = 1; i <= 360; i++) {
      const a = rate * i / 120;
      movePinch(body, { x: 510 - radius + radius * Math.cos(a), y: 260 + radius * Math.sin(a) });
      stepBody(body, 1 / 120, bounds);
      if (i > 120) speeds.push(body.omega);
    }
    assert.ok(direction * body.angle > Math.PI * 3.5);
    assert.ok(speeds.every(speed => direction * speed > Math.abs(rate) * .8), 'motion does not stall or reverse');
    const mean = speeds.reduce((sum, speed) => sum + speed, 0) / speeds.length;
    const deviation = Math.sqrt(speeds.reduce((sum, speed) => sum + (speed - mean) ** 2, 0) / speeds.length);
    assert.ok(deviation < .3, `steady circular input should give steady rotation: ${deviation}`);
  }
});

test('subpixel pointer events and different rendering rates give the same turns', () => {
  const angles = [];
  for (const fps of [30, 60, 120]) for (const pointerHz of [60, 240, 1000]) {
    const body = createBody('chiikawa', 450, 260, 200);
    beginPinch(body, { x: 510, y: 260 });
    let event = 1;
    for (let frame = 1; frame <= fps * 8; frame++) {
      const now = frame / fps;
      while (event / pointerHz <= now + 1e-9) {
        const angle = event / pointerHz * Math.PI / 2;
        movePinch(body, { x: 450 + 60 * Math.cos(angle), y: 260 + 60 * Math.sin(angle) });
        event++;
      }
      stepBody(body, 1 / fps, bounds);
    }
    assert.ok(Math.abs(body.angle - Math.PI * 4) < .25, 'two slow circles produce two turns');
    angles.push(body.angle);
  }
  assert.ok(Math.max(...angles) - Math.min(...angles) < .1, 'device and frame rate do not change the gesture');
});

test('reversing a circular stroke brakes smoothly and follows the new direction', () => {
  const body = createBody('usagi', 450, 260, 200);
  beginPinch(body, { x: 510, y: 260 });
  let angle = 0;
  for (let i = 0; i < 480; i++) {
    angle += (i < 240 ? 1 : -1) * Math.PI / 180;
    movePinch(body, { x: 450 + 60 * Math.cos(angle), y: 260 + 60 * Math.sin(angle) });
    const previous = body.omega;
    stepBody(body, 1 / 120, bounds);
    assert.ok(Math.abs(body.omega - previous) < .6, 'direction changes do not snap');
    if (i === 280) assert.ok(body.omega < -.8, 'responds to reversal within a third of a second');
  }
  assert.ok(body.omega < -1.5);
  const releasedAngle = body.angle;
  endPinch(body);
  stepBody(body, 1 / 60, bounds);
  assert.ok(body.angle < releasedAngle, 'release keeps the latest direction, not an old target');
});

test('straight center drags and reversals do not invent a half-turn', () => {
  const body = createBody('chiikawa', 450, 260, 200);
  beginPinch(body, { x: 450, y: 260 });
  for (let i = 0; i < 240; i++) {
    movePinch(body, { x: 450 + 50 * Math.sin(i / 120 * Math.PI), y: 260 });
    stepBody(body, 1 / 120, bounds);
    assert.ok(Math.abs(body.angle) < .4, 'straight movement should mostly carry the character');
  }
});

test('525 spring nodes deform locally, lag independently, and settle safely', () => {
  for (const dt of [1 / 120, 1 / 30, .05]) {
    const body = createBody('usagi', 450, 240, 200);
    const d = body.deformation, mesh = d.mesh;
    assert.equal(mesh.count, 525);
    Object.assign(d, { x: .3, y: .2, tx: 40, ty: -25 });
    simulate(body, .35, dt, 1);
    const near = 5 * 21 + 6, far = 22 * 21 + 18;
    assert.ok(mesh.x[near] > mesh.x[far] + .5, 'a tug concentrates around the contact');
    assert.ok(mesh.active);
    const before = mesh.x[near];
    d.tx = 0; d.ty = 0;
    stepBody(body, dt, bounds, 1);
    assert.ok(mesh.x[near] > before, 'nodes keep wobbling after the force ends');
    simulate(body, 10, dt, 1);
    assert.ok([...mesh.x, ...mesh.y, ...mesh.vx, ...mesh.vy].every(Number.isFinite));
    assert.equal(mesh.active, false, 'the mesh settles back to its resting shape');
  }
});
