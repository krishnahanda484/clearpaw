// Plain checks on a bill. They only ask for a closer look; they never call a bill fake.
import { rm } from './money.js';
export function sumCheck(b) {
  if (b.total === null || !b.items.length) return { ok: null, text: 'The items or the total could not be read, so the sums were not checked.' };
  const bad = b.items.filter(i => i.qty > 0 && i.unit !== null && Math.abs(i.qty * i.unit - i.sen) > 1);
  if (bad.length) return { ok: false, text: `${bad[0].name}: ${bad[0].qty} × ${rm(bad[0].unit)} is not ${rm(bad[0].sen)}.` };
  const s = b.items.reduce((t, i) => t + i.sen, 0) + b.tax - b.discount + b.rounding, d = b.total - s;
  // Some bills print the tax for information only, already inside the prices.
  if (b.tax > 0 && Math.abs(d + b.tax) <= 4) return { ok: true, text: `The items add up to the total, ${rm(b.total)}. The tax is already included.` };
  // Malaysian cash bills round to 5 sen, so up to 4 sen may be missing from the page.
  return Math.abs(d) <= 4 ? { ok: true, text: `The items add up to the total, ${rm(b.total)}.` } : { ok: false, text: `The items add up to ${rm(s)}, but the total says ${rm(b.total)}. The difference is ${rm(Math.abs(d))}. Check first that nothing was misread.` };
}
export const currencyCheck = b => b.currency === 'other' ? { ok: false, text: 'This bill does not seem to be in ringgit. ClearPaw only handles amounts in RM.' } : null;
export const billKey = b => b.invoice ? [b.clinic, b.invoice].map(s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '')).join('|') : '';
export function dhash(rgba, w, h) { // 16x16 difference hash over area averages, as 256 bits
  const N = 16, g = [];
  for (let y = 0; y < N; y++) for (let x = 0; x <= N; x++) {
    const x0 = Math.floor(x * w / (N + 1)), x1 = Math.max(x0 + 1, Math.floor((x + 1) * w / (N + 1))), y0 = Math.floor(y * h / N), y1 = Math.max(y0 + 1, Math.floor((y + 1) * h / N)); let s = 0, n = 0;
    for (let j = y0; j < y1; j += 2) for (let i = x0; i < x1; i += 2) { const p = (j * w + i) * 4; s += rgba[p] * .299 + rgba[p + 1] * .587 + rgba[p + 2] * .114; n++; }
    g.push(s / n);
  }
  let o = '';
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) o += g[y * (N + 1) + x + 1] > g[y * (N + 1) + x] + 1 ? '1' : '0';
  return o;
}
export const hamming = (a, b) => { if (!a || !b || a.length !== b.length) return 999; let d = 0; for (let i = 0; i < a.length; i++) d += a[i] !== b[i]; return d; };
export function reuseCheck(bill, hash, cases) {
  const k = billKey(bill), same = k && cases.find(c => billKey(c.bill) === k);
  if (same) return { ok: false, text: `Invoice ${bill.invoice} from this clinic was already used for ${same.pet}.`, caseId: same.id };
  const look = cases.find(c => hamming(hash, c.hash) <= 4);
  if (look) return { ok: false, text: `This photo looks the same as the bill for ${look.pet}.`, caseId: look.id };
  return k ? { ok: true, text: 'This invoice number has not been used here before.' } : { ok: null, text: 'No invoice number was found, so reuse could only be checked by photo.' };
}
