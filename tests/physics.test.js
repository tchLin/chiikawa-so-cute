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

 test('straight dragging stays a pinch and circular motion releases back to a dangle', () => {
  const body = createBody('chiikawa', 450, 260, 200);
  const grip = beginPinch(body, { x: 510, y: 260 });
  for (let i = 1; i <= 60; i++) {
    movePinch(body, { x: 510 + i, y: 260 }); stepBody(body, 1 / 60, bounds);
    assert.equal(grip.rotating, false);
  }
  endPinch(body, true);
  Object.assign(body, createBody('chiikawa', 450, 260, 200));
  beginPinch(body, { x: 510, y: 260 });
  for (let i = 1; i <= 180; i++) {
    const a = -i / 180 * Math.PI * 4;
    movePinch(body, { x: 450 + Math.cos(a) * 60, y: 260 + Math.sin(a) * 60 }); stepBody(body, 1 / 60, bounds);
  }
  assert.ok(body.angle < -Math.PI * 3, 'counterclockwise circles also rotate');
  assert.equal(body.grip.rotating, true);
  simulate(body, .4);
  assert.equal(body.grip.rotating, false, 'stationary pointer returns to gravity');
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
