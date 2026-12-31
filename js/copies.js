// Finds characters that were copied from elsewhere on the same bill. In a real print or scan no two characters
// have quite the same pixels; a pasted one nearly does. Works on grey values, on the visitor's device.
export function characters(g, W, H) {
  const hist = new Float64Array(256); for (let i = 0; i < g.length; i++) hist[g[i]]++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i]; let wb = 0, sb = 0, top = -1, T = 128;
  for (let i = 0; i < 256; i++) { wb += hist[i]; if (!wb) continue; const wf = g.length - wb; if (!wf) break; sb += i * hist[i]; const d = sb / wb - (sum - sb) / wf, v = wb * wf * d * d; if (v > top) { top = v; T = i; } }
  const seen = new Uint8Array(W * H), st = new Int32Array(W * H), out = [];
  for (let s = 0; s < g.length; s++) {
    if (seen[s] || g[s] > T) continue; let n = 0, a = 0, x0 = W, x1 = 0, y0 = H, y1 = 0; st[n++] = s; seen[s] = 1;
    while (n) { const p = st[--n], x = p % W, y = (p - x) / W; a++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const u = x + dx, v = y + dy; if (u < 0 || v < 0 || u >= W || v >= H) continue; const q = v * W + u; if (!seen[q] && g[q] <= T) { seen[q] = 1; st[n++] = q; } } }
    const w = x1 - x0 + 1, h = y1 - y0 + 1; if (h >= 12 && h <= 90 && w >= 6 && w <= 90 && a >= 15) out.push({ x: x0, y: y0, w, h, best: 9, mate: -1 });
  }
  return out;
}
export function findCopies(g, W, H, cap = .5) {
  const c = characters(g, W, H).filter(k => k.x > 1 && k.y > 1 && k.x + k.w + 2 < W && k.y + k.h + 2 < H), by = new Map();
  c.forEach((k, i) => { let s = 0, q = 0, n = (k.w + 2) * (k.h + 2); for (let y = k.y - 1; y <= k.y + k.h; y++) for (let x = k.x - 1; x <= k.x + k.w; x++) { const v = g[y * W + x]; s += v; q += v * v; } k.sd = Math.sqrt(Math.max(0, q / n - (s / n) ** 2)); const key = k.w * 100 + k.h; by.has(key) ? by.get(key).push(i) : by.set(key, [i]); });
  c.forEach((a, i) => {
    if (a.sd < 25) return; const n = (a.w + 2) * (a.h + 2);
    for (let dw = -1; dw <= 1; dw++) for (let dh = -1; dh <= 1; dh++) for (const j of by.get((a.w + dw) * 100 + a.h + dh) || []) {
      if (j === i) continue; const b = c[j]; if (Math.abs(a.x - b.x) < 3 && Math.abs(a.y - b.y) < 3) continue;
      for (let sy = -1; sy <= 1; sy++) for (let sx = -1; sx <= 1; sx++) {
        const X = b.x + sx - 1, Y = b.y + sy - 1; if (X < 0 || Y < 0 || X + a.w + 2 > W || Y + a.h + 2 > H) continue; const lim = (Math.min(cap, a.best) * a.sd) ** 2 * n; let e = 0;
        for (let y = 0; y < a.h + 2 && e < lim; y++) { let p = (a.y - 1 + y) * W + a.x - 1, q = (Y + y) * W + X; for (let x = 0; x < a.w + 2; x++) { const d = g[p++] - g[q++]; e += d * d; } }
        if (e < lim) { a.best = Math.sqrt(e / n) / a.sd; a.mate = j; }
      }
    }
  });
  return c;
}
export function judge(c, thr, maxShare = .2) {
  const m = c.filter(k => k.best <= thr), share = c.length ? m.length / c.length : 0, best = c.reduce((t, k) => Math.min(t, k.best), 9);
  return { state: c.length < 25 ? 'few' : share > maxShare ? 'digital' : m.length ? 'copy' : 'clear', best, share, marks: m.sort((a, b) => a.best - b.best).slice(0, 6) };
}
