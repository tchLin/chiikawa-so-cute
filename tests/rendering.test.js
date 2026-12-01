import test from 'node:test';
import assert from 'node:assert/strict';
import { drawSoftSprite } from '../src/art.js';
import { createBody, beginPinch, stepBody } from '../src/physics.js';
import { sampleDeformation } from '../src/soft-mesh.js';

test('phone rendering stays within 198 texture draws and keeps the exact pin on the dense soft body', () => {
  const body = createBody('chiikawa', 300, 300, 200);
  beginPinch(body, { x: 274, y: 239.25 });
  for (let i = 0; i < 60; i++) stepBody(body, 1 / 60, { width: 900, floor: 600 });
  assert.equal(body.deformation.mesh.count, 525);
  assert.ok(body.deformation.mesh.active);
  const transforms = []; let draws = 0;
  const ctx = new Proxy({}, { get: (_, method) => method === 'drawImage' ? () => draws++ : method === 'transform' ? (...args) => transforms.push(args) : () => {} });
  drawSoftSprite(ctx, { width: 640, height: 720 }, body.deformation, 200, 225, 8);
  assert.ok(draws <= 198 && draws > 1, 'soft drawing must stay within the phone budget');
  const { x: u, y: v } = body.deformation;
  const offset = sampleDeformation(body.deformation, u, v);
  const expected = { x: (u - .5) * 200 + offset.x, y: (v - .5) * 225 + offset.y };
  const closest = Math.min(...transforms.map(([a,b,c,d,e,f]) => Math.hypot(a*u*640+c*v*720+e-expected.x,b*u*640+d*v*720+f-expected.y)));
  assert.ok(closest < 1e-6, 'the pin still maps exactly onto the visible artwork');
});

test('an undisturbed character takes a single texture draw', () => {
  const body = createBody('chiikawa', 300, 300, 200); let draws = 0;
  drawSoftSprite({ drawImage() { draws++; } }, { width: 640, height: 720 }, body.deformation, 200, 225, 8);
  assert.equal(draws, 1);
});
