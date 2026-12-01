// A 21 × 25 spring lattice: 525 independently moving points. Neighbor springs
// spread a tug through the skin; softer ear/edge nodes lag behind the center.
export function createSoftMesh(columns = 20, rows = 24) {
  const count = (columns + 1) * (rows + 1);
  return { columns, rows, count, x: new Float32Array(count), y: new Float32Array(count), vx: new Float32Array(count), vy: new Float32Array(count), active: false, weights: new Float32Array(count), weightX: NaN, weightY: NaN };
}

export function stepSoftMesh(d, size, h, softness, reduced) {
  const mesh = d.mesh;
  if (!mesh || (!mesh.active && Math.abs(d.dx) + Math.abs(d.dy) < .001)) return;
  const { columns, rows, x, y, vx, vy } = mesh;
  const stride = columns + 1;
  const stiffness = 100 - softness * 64;
  const damping = reduced ? 23 : 5.7;
  let energy = 0;
  // A held contact is fixed in sprite coordinates. Compute its falloff once,
  // rather than evaluating 525 exponentials on every physics substep.
  if (mesh.weightX !== d.x || mesh.weightY !== d.y) {
    for (let row = 0; row <= rows; row++) for (let col = 0; col <= columns; col++) {
      mesh.weights[row * stride + col] = Math.exp(-((col / columns - d.x) ** 2 + (row / rows - d.y) ** 2) / .065);
    }
    mesh.weightX = d.x; mesh.weightY = d.y;
  }
  // Update velocities together, then positions, so neighbors see the same time.
  for (let row = 0; row <= rows; row++) for (let col = 0; col <= columns; col++) {
    const i = row * stride + col, u = col / columns, v = row / rows;
    const weight = mesh.weights[i];
    const flexible = v < .3 || u < .2 || u > .8 ? .68 : 1;
    let nx = 0, ny = 0, count = 0;
    if (col > 0) { nx += x[i - 1]; ny += y[i - 1]; count++; }
    if (col < columns) { nx += x[i + 1]; ny += y[i + 1]; count++; }
    if (row > 0) { nx += x[i - stride]; ny += y[i - stride]; count++; }
    if (row < rows) { nx += x[i + stride]; ny += y[i + stride]; count++; }
    vx[i] += ((d.dx * weight - x[i]) * stiffness * flexible + (nx / count - x[i]) * 65 - damping * vx[i]) * h;
    vy[i] += ((d.dy * weight - y[i]) * stiffness * flexible + (ny / count - y[i]) * 65 - damping * vy[i]) * h;
  }
  const limit = size * .25;
  for (let i = 0; i < mesh.count; i++) {
    x[i] = Math.max(-limit, Math.min(limit, x[i] + vx[i] * h));
    y[i] = Math.max(-limit, Math.min(limit, y[i] + vy[i] * h));
    energy = Math.max(energy, Math.abs(x[i]) + Math.abs(y[i]) + (Math.abs(vx[i]) + Math.abs(vy[i])) * .1);
  }
  mesh.active = energy > .025;
}

export function sampleDeformation(d, u, v) {
  const mesh = d.mesh;
  if (!mesh?.active) {
    const weight = Math.exp(-((u - d.x) ** 2 + (v - d.y) ** 2) / .065);
    return { x: d.dx * weight, y: d.dy * weight };
  }
  const gx = Math.max(0, Math.min(mesh.columns, u * mesh.columns));
  const gy = Math.max(0, Math.min(mesh.rows, v * mesh.rows));
  const col = Math.min(mesh.columns - 1, Math.floor(gx)), row = Math.min(mesh.rows - 1, Math.floor(gy));
  const fx = gx - col, fy = gy - row, i = row * (mesh.columns + 1) + col;
  const blend = values => (values[i] * (1 - fx) + values[i + 1] * fx) * (1 - fy)
    + (values[i + mesh.columns + 1] * (1 - fx) + values[i + mesh.columns + 2] * fx) * fy;
  return { x: blend(mesh.x), y: blend(mesh.y) };
}
