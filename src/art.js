import { sampleDeformation } from './soft-mesh.js';
// The playable artwork is the unmodified official transparent PNG, rendered
// into a consistent canvas box so its original proportions and ink remain intact.
export const CHARACTERS = [
  { id: 'chiikawa', name: 'Chiikawa', color: '#e39aa2', voice: 740 },
  { id: 'hachiware', name: 'Hachiware', color: '#7eabc0', voice: 620 },
  { id: 'usagi', name: 'Usagi', color: '#c6a34d', voice: 920 },
];

export async function loadImage(src) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

export function prepareCharacter(image, id) {
  const canvas = document.createElement('canvas');
  canvas.width = 640; canvas.height = 720;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is unavailable');
  const scale = Math.min(564 / image.width, 652 / image.height);
  const width = image.width * scale, height = image.height * scale;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, (640 - width) / 2, 668 - height, width, height);
  const pixels = context.getImageData(0, 0, 640, 720).data;
  const alpha = new Uint8Array(640 * 720);
  for (let i = 0; i < alpha.length; i++) alpha[i] = pixels[i * 4 + 3];
  // Expression is drawn at runtime in the same coordinate system as the
  // original image. Only the two eye areas change; the source PNG stays intact.
  const face = {
    chiikawa: { height: 186, eyes: [[61, 69], [110, 69]], radius: 12 },
    hachiware: { height: 193, eyes: [[61, 78], [110, 78]], radius: 12 },
    usagi: { height: 239, eyes: [[64, 122], [109, 122]], radius: 10.5 },
  }[id];
  let squeezed = canvas;
  if (face) {
    squeezed = document.createElement('canvas');
    squeezed.width = 640; squeezed.height = 720;
    const eyes = squeezed.getContext('2d');
    eyes.drawImage(canvas, 0, 0);
    const sx = width / 174, sy = height / face.height;
    const left = (640 - width) / 2, top = 668 - height;
    for (const [index, [ex, ey]] of face.eyes.entries()) {
      const x = left + ex * sx, y = top + ey * sy;
      const sampleX = Math.round(left + (ex - face.radius - 3) * sx);
      const sampleY = Math.round(y);
      const offset = (sampleY * 640 + sampleX) * 4;
      eyes.fillStyle = `rgb(${pixels[offset]},${pixels[offset + 1]},${pixels[offset + 2]})`;
      eyes.beginPath(); eyes.ellipse(x, y, face.radius * sx, (face.radius + 1) * sy, 0, 0, Math.PI * 2); eyes.fill();
      eyes.strokeStyle = '#472b26'; eyes.lineWidth = sx * 2.8;
      eyes.lineCap = 'round'; eyes.lineJoin = 'round';
      const direction = index === 0 ? 1 : -1;
      eyes.beginPath();
      eyes.moveTo(x - direction * 6.2 * sx, y - 5.8 * sy);
      eyes.quadraticCurveTo(x, y - 2.2 * sy, x + direction * 5.3 * sx, y);
      eyes.quadraticCurveTo(x - direction * .6 * sx, y + 2.8 * sy, x - direction * 6.2 * sx, y + 5.5 * sy);
      eyes.stroke();
    }
  }
  return { image: canvas, squeezed, hitMask: { width: 640, height: 720, alpha } };
}

// A small strip mesh bends a localized patch of the artwork under the pointer.
// Undisturbed friends take one draw call; deformation is active only during play.
export function drawSoftSprite(ctx, image, deform, width, height, detail = 12) {
  const { x, y, dx, dy } = deform;
  if (!deform.mesh?.active && Math.abs(dx) + Math.abs(dy) < .15) {
    ctx.drawImage(image, -width / 2, -height / 2, width, height);
    return;
  }
  // Include the exact contact as a mesh vertex so the pinched pixel cannot
  // slide away from the cursor between otherwise evenly spaced mesh points.
  const grid = (count, contact) => [...new Set([...Array.from({ length: count + 1 }, (_, i) => i / count), Math.min(1, Math.max(0, contact))])].sort((a, b) => a - b);
  // Rendering density is independent of the 525-node spring simulation.
  // Phone-size sprites need fewer patches; keep the exact grip vertex in both.
  const rowsWanted = Math.round(detail * 1.2);
  let cached = deform.renderGrid;
  if (!cached || cached.detail !== detail || cached.x !== x || cached.y !== y) {
    cached = deform.renderGrid = { detail, x, y, us: grid(detail, x), vs: grid(rowsWanted, y) };
  }
  const { us, vs } = cached;
  const columns = us.length - 1, rows = vs.length - 1;
  const points = [];
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col <= columns; col++) {
      const u = us[col], v = vs[row];
      const offset = sampleDeformation(deform, u, v);
      points.push({ x: (u - .5) * width + offset.x, y: (v - .5) * height + offset.y, u: u * image.width, v: v * image.height });
    }
  }
  function triangle(a, b, c) {
    const det = a.u * (b.v - c.v) + b.u * (c.v - a.v) + c.u * (a.v - b.v);
    const m11 = (a.x * (b.v - c.v) + b.x * (c.v - a.v) + c.x * (a.v - b.v)) / det;
    const m12 = (a.y * (b.v - c.v) + b.y * (c.v - a.v) + c.y * (a.v - b.v)) / det;
    const m21 = (a.x * (c.u - b.u) + b.x * (a.u - c.u) + c.x * (b.u - a.u)) / det;
    const m22 = (a.y * (c.u - b.u) + b.y * (a.u - c.u) + c.y * (b.u - a.u)) / det;
    ctx.save();
    ctx.beginPath();
    // Tiny overlapping triangles avoid subpixel antialiasing seams.
    const cx = (a.x + b.x + c.x) / 3, cy = (a.y + b.y + c.y) / 3;
    for (const [i, point] of [a, b, c].entries()) {
      const expansion = 1 + 1 / Math.max(1, Math.hypot(point.x - cx, point.y - cy));
      const px = cx + (point.x - cx) * expansion;
      const py = cy + (point.y - cy) * expansion;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.clip();
    ctx.transform(m11, m12, m21, m22, a.x - m11 * a.u - m21 * a.v, a.y - m12 * a.u - m22 * a.v);
    ctx.drawImage(image, 0, 0);
    ctx.restore();
  }
  for (let row = 0; row < rows; row++) for (let col = 0; col < columns; col++) {
    const i = row * (columns + 1) + col;
    triangle(points[i], points[i + 1], points[i + columns + 1]);
    triangle(points[i + 1], points[i + columns + 2], points[i + columns + 1]);
  }
}
