// Reads the bill and looks for altered areas. Both run on the visitor's own device; nothing is uploaded.
import { findCopies, judge } from './copies.js';
let worker;
export async function toCanvas(file) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Please choose a JPG, PNG or WebP photo.');
  if (file.size > 15e6) throw new Error('This photo is over 15 MB. Please choose a smaller one.');
  let b; try { b = await createImageBitmap(file); } catch { throw new Error('This photo could not be opened. Please try another one.'); }
  if (b.width < 250 || b.height < 250) throw new Error('This photo is too small to read. Please take a closer, sharper one.');
  const f = Math.min(1, 2400 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * f); c.height = Math.round(b.height * f);
  const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height); b.close(); return c;
}
function forReading(c) { // grey, evenly lit, and large enough for the reader
  const f = Math.min(3, Math.max(1, 1500 / c.width)), W = Math.round(c.width * f), H = Math.round(c.height * f), o = document.createElement('canvas'); o.width = W; o.height = H; const g = o.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, W, H);
  const im = g.getImageData(0, 0, W, H), d = im.data, S = 32, w = Math.ceil(W / S), h = Math.ceil(H / S), paper = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = []; for (let j = y * S; j < Math.min(H, (y + 1) * S); j += 3) for (let i = x * S; i < Math.min(W, (x + 1) * S); i += 3) { const p = (j * W + i) * 4; v.push(d[p] * .299 + d[p + 1] * .587 + d[p + 2] * .114); } v.sort((a, b) => a - b); paper[y * w + x] = v[Math.floor(v.length * .8)]; }
  const at = (x, y) => paper[Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = x / S - .5, v = y / S - .5, a = Math.floor(u), b = Math.floor(v), s = u - a, t = v - b, q = (at(a, b) * (1 - s) + at(a + 1, b) * s) * (1 - t) + (at(a, b + 1) * (1 - s) + at(a + 1, b + 1) * s) * t, p = (y * W + x) * 4; d[p] = d[p + 1] = d[p + 2] = Math.min(255, 245 * (d[p] * .299 + d[p + 1] * .587 + d[p + 2] * .114) / Math.max(40, q)); }
  g.putImageData(im, 0, 0); return o;
}
export async function readText(canvas, onStep) {
  const base = new URL('../vendor/tess/', import.meta.url).href;
  if (!worker) worker = (async () => { const T = (await import('../vendor/tess/tesseract.esm.min.js')).default, w = await T.createWorker('eng', 1, { workerPath: base + 'worker.min.js', corePath: base.slice(0, -1), langPath: base.slice(0, -1), workerBlobURL: false, logger: m => m.status === 'recognizing text' && worker.step?.(m.progress) }); await w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' }); return w; })();
  worker.step = onStep;
  try { return (await (await worker).recognize(forReading(canvas))).data.text; } catch (e) { worker = null; throw new Error('The bill reader could not start. You can type the items in yourself.', { cause: e }); }
}
export const CUT = .08; // set on training and validation receipts, see the notebook
export async function findAltered(canvas) {
  // Same form as in the notebook: grey, saved once as JPEG 92.
  const W = canvas.width, H = canvas.height, k = document.createElement('canvas'); k.width = W; k.height = H; const g = k.getContext('2d', { willReadFrequently: true }); g.drawImage(canvas, 0, 0);
  const im = g.getImageData(0, 0, W, H), p = im.data; for (let i = 0; i < p.length; i += 4) p[i] = p[i + 1] = p[i + 2] = p[i] * .299 + p[i + 1] * .587 + p[i + 2] * .114; g.putImageData(im, 0, 0);
  const b = await createImageBitmap(await new Promise(r => k.toBlob(r, 'image/jpeg', .92))); g.drawImage(b, 0, 0); b.close(); const d = g.getImageData(0, 0, W, H).data, a = new Uint8Array(W * H); for (let i = 0; i < a.length; i++) a[i] = d[i * 4];
  const r = judge(findCopies(a, W, H), CUT);
  if (r.state === 'few') return { ok: null, text: 'Too little clear text was found to look for pasted characters.' };
  if (r.state === 'digital') return { ok: null, text: 'This looks like a computer-made file, not a scan or photo, so this check does not apply. Ask the clinic to confirm it.' };
  if (r.state === 'clear') return { ok: true, text: 'No pasted characters were found. Resized photos and careful edits can get past this check.' };
  return { ok: false, text: 'Some characters match each other almost pixel for pixel. One of them may have been pasted. They are marked on the photo.', marks: r.marks.map(m => ({ x: (m.x - 5) / W, y: (m.y - 5) / H, w: (m.w + 10) / W, h: (m.h + 10) / H })) };
}
