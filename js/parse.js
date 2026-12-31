// Turns the lines read from a bill into items, extras and a total. A person always confirms the result.
import { toSen } from './money.js';
const CUR = '(?:RM|S?\\$|MYR|SGD)', AMT = new RegExp(`(-?)\\s*(?:${CUR}\\s*)?(-?)(?<![\\d.,/]|\\d-)((?:\\d{1,3}(?:,\\d{3})+|\\d+)\\s?[.,]\\s?\\d{2})\\s*(?:\\+?\\s?tx|SR|ZR|S|Z|T)?[\\s.*]*$`, 'i');
const TOTAL = /\b(grand\s*total|total|jumlah|amount\s*due|nett?|balance\s*due)\b/i;
const SUB = /\b(sub\s*-?\s*total|total\s*(excl|before|exclud))/i;
const TAX = /\b(sst|gst|service\s*tax|cukai|tax)\b/i;
const ROUND = /\bround/i, DISC = /\b(discount|disc|diskaun)\b/i;
const PAY = /^\W*(cash|tunai|change|baki|paid|payments?|visa|master|credit|debit|card|tendered|deposit|your current balance|old balance|balance forward)\b(?!\s+for\b)/i;
const HEAD = /\b(description|item|qty|quantity|price|amount)\b.*\b(qty|price|amount|rm)\b/i;
const fixDigits = s => s.replace(/(?<=\d[.,]?)[oOlI\d]{1,3}\b/g, m => m.replace(/[oO]/g, '0').replace(/[lI]/g, '1'));
export function amountOf(line) {
  const m = fixDigits(line).match(AMT); if (!m) return null;
  const v = toSen(m[3].replace(/\s/g, '').replace(/,(\d{2})$/, '.$1')); if (v === null) return null;
  return { sen: m[1] || m[2] ? -v : v, label: fixDigits(line).slice(0, m.index).trim() };
}
const tidy = s => { s = s.replace(/^[\s.:*“”"'-]+|[\s.:*“”"'-]+$/g, '').replace(/\s[il|!]!?$/, ''); return (s.includes('(') ? s : s.replace(/[)\]]+$/, '')).trim().slice(0, 80); };
function readItem(a) {
  a = { ...a, label: a.label.replace(new RegExp(`\\s*${CUR}\\s*$`, 'i'), '') };
  const only = a.label.match(/^(.*[a-z)].*?)\s+(\d{1,3}(?:\.\d)?)$/i); // name, quantity, line total and no unit price
  if (only && !/\d\.\d{2}$/.test(a.label)) return { name: tidy(only[1]), qty: null, unit: null, sen: a.sen };
  const p = a.label.match(/^(.*\S)\s+(?:RM\s*)?((?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2})$/); // a price column before the amount
  if (!p) return { name: tidy(a.label), qty: 1, unit: a.sen, sen: a.sen };
  const unit = toSen(p[2]), q = p[1].match(/^(.*\S)\s+(\d{1,3})[)\].,]?(?:\s*[xX@])?$/);
  if (q) return { name: tidy(q[1]), qty: +q[2], unit, sen: a.sen };
  // The quantity was not readable: use it only if the numbers settle it, and otherwise leave it open.
  const n = unit > 0 && a.sen % unit === 0 && a.sen / unit < 100 ? a.sen / unit : null;
  return { name: tidy(p[1].replace(/\s+[il|!)\]]{1,2}$/i, '')), qty: n, unit, sen: a.sen };
}
export function parseBill(text) {
  const lines = String(text).split(/\r?\n/).map(l => l.replace(/[|_~]+/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const r = { clinic: '', invoice: '', date: '', items: [], tax: 0, rounding: 0, discount: 0, subtotal: null, total: null };
  r.clinic = (lines.find(l => /\b(klinik|clinic|vet|veterinary|animal|hospital|haiwan)\b/i.test(l)) || lines.find(l => /[a-z]{4}/i.test(l)) || '').slice(0, 80);
  for (const l of lines) {
    const inv = !/\btotal\b/i.test(l) && l.match(/\b(?:invoice|inv|bill|receipt|resit|transaction)\s*(?:no|number|#)?\s*[.:#]*\s*([A-Z0-9][A-Z0-9\/-]{2,20})\b/i);
    if (inv && !r.invoice && /\d/.test(inv[1])) r.invoice = inv[1].toUpperCase();
    const d = l.match(/\b(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{4})\b/i);
    if (d && !r.date) r.date = d[1];
  }
  const whole = lines.join('\n'); r.currency = /\bRM\s?\d|\bRM\b|\bMYR\b/.test(whole) ? 'RM' : /\$\s?\d|\bTotal \$|\b(SGD|USD|NZD|AUD|INR)\b|[₹€£]/.test(whole) ? 'other' : '';
  let done = false, prev = '';
  for (const raw of lines) {
    // A label can break over two lines, such as "Subtotal (exc" then "GST): 607.38".
    const l = SUB.test(prev) && !amountOf(prev) && TAX.test(raw) ? prev + ' ' + raw : raw; prev = raw;
    if (HEAD.test(l) && !/\d[.,]\d{2}\s*$/.test(l)) continue;
    const a = amountOf(l); if (!a) continue;
    const day = a.label.replace(/^\W*\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\s+/, ''); if (day !== a.label) a.label = day.replace(/^\d{1,3}\s+(?=[A-Z])/i, ''); // a date column, then a quantity
    if (SUB.test(l)) { r.subtotal = a.sen; done = true; }
    else if (ROUND.test(l)) r.rounding = a.sen;
    else if (DISC.test(l)) r.discount = Math.abs(a.sen);
    else if (PAY.test(a.label)) done = true;
    else if (TOTAL.test(l)) { r.total = a.sen; done = true; }
    else if (TAX.test(l)) r.tax = a.sen;
    else if (!done && a.sen > 0 && /[a-z]{2}/i.test(a.label)) {
r.items.push(readItem(a));
    }
  }
  return r;
}
