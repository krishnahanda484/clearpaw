// Demo storage in this browser. Rules live here so no screen can skip them.
const KEY = 'clearpaw-v1';
export const LIMITS = { perMinute: 8, minGift: 100, maxGift: 200000 };
const bill = (clinic, invoice, date, items) => ({ clinic, invoice, date, tax: 0, rounding: 0, discount: 0, subtotal: null, items: items.map(([name, sen]) => ({ name, qty: 1, unit: sen, sen })), total: items.reduce((t, i) => t + i[1], 0) });
const C = 'Klinik Haiwan Contoh';
const mk = (id, pet, kind, story, b, given, status) => ({ id, pet, kind, story, bill: b, hash: '', checks: null, status, sample: true, items: b.items.map((i, k) => ({ name: i.name, sen: i.sen, given: given[k] || 0 })) });
export const seed = () => ({ v: 1, gifts: [], cases: [
  mk('oyen', 'Oyen', 'cat', 'Found behind a food court with a broken back leg. He purrs through every bandage change.', bill(C, 'KHC-2041', '18/12/2026', [['Consultation', 6000], ['X-ray, two views', 18000], ['Leg splint', 24000], ['Pain relief, 7 days', 8500], ['Ward, 3 nights', 21000]]), [6000, 18000, 9500, 0, 4000], 'open'),
  mk('bobo', 'Bobo', 'dog', 'A roadside puppy with tick fever. She is eating again and needs a second blood test.', bill(C, 'KHC-2052', '21/12/2026', [['Blood test', 14000], ['Doxycycline, 28 days', 9500], ['Tick treatment', 5500]]), [3500, 0, 5500], 'open'),
  mk('milo', 'Milo', 'cat', 'Blocked bladder, caught in time. His rescuer drove him in at midnight.', bill(C, 'KHC-1987', '02/12/2026', [['Emergency consultation', 12000], ['Catheter and flush', 32000], ['Ward, 2 nights', 14000]]), [12000, 32000, 14000], 'paid')
] });
export const need = c => c.items.reduce((t, i) => t + i.sen, 0), given = c => c.items.reduce((t, i) => t + i.given, 0);
export class Store {
  constructor(box) { this.box = box; let d = null; try { d = JSON.parse(box.getItem(KEY)); } catch { /* unreadable: start again */ } this.d = d && d.v === 1 && Array.isArray(d.cases) && Array.isArray(d.gifts) ? d : seed(); }
  save() { try { this.box.setItem(KEY, JSON.stringify(this.d)); return true; } catch { return false; } }
  reset() { this.d = seed(); this.save(); }
  get(id) { return this.d.cases.find(c => c.id === id); }
  add(c) {
    // Every new bill waits for a person, whatever the automatic checks said.
    const n = { ...c, id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), status: 'review', sample: false, items: c.bill.items.map(i => ({ name: i.name, sen: i.sen, given: 0 })) };
    const extra = c.bill.total - need(n);
    if (extra > 0) { // Only tax and rounding printed on the bill can be funded. Any other gap is shown to the reviewer and stays closed to gifts.
      const known = Math.max(0, (c.bill.tax || 0) + (c.bill.rounding || 0)), part = extra - known <= 4 ? extra : known;
      if (part > 0) n.items.push({ name: 'Tax and rounding', sen: part, given: 0 }); if (extra > part) n.gap = extra - part;
    }
    else if (extra < 0) { let cut = -extra; for (const i of [...n.items].sort((a, b) => b.sen - a.sen)) { const t = Math.min(cut, i.sen); i.sen -= t; cut -= t; } n.items = n.items.filter(i => i.sen > 0); }
    this.d.cases.unshift(n); this.save(); return n;
  }
  decide(id, what) {
    const c = this.get(id), next = { review: { approve: 'open', photo: 'photo', reject: 'closed' }, photo: { approve: 'open', reject: 'closed' }, funded: { paid: 'paid' } }[c?.status]?.[what];
    if (!next) throw new Error('That step is not possible for this case.'); c.status = next; this.save(); return c;
  }
  give(id, idx, sen, now = Date.now()) {
    const c = this.get(id), i = c?.items[idx];
    if (!i || c.status !== 'open') throw new Error('This case is not open for gifts.');
    if (!Number.isInteger(sen) || sen <= 0) throw new Error('Enter an amount such as 20 or 12.50.');
    const left = i.sen - i.given;
    if (left <= 0) throw new Error('This item is already paid for. Thank you!');
    if (sen > left) throw new Error('That is more than this item still needs.');
    if (sen < Math.min(LIMITS.minGift, left)) throw new Error('The smallest gift is RM1.');
    if (sen > LIMITS.maxGift) throw new Error('The largest single gift is RM2,000.');
    if (this.d.gifts.filter(g => now - g.at < 60000).length >= LIMITS.perMinute) throw new Error('Too many payments in one minute. Please wait and try again.');
    i.given += sen; const g = { id: 'T' + now.toString(36).toUpperCase(), case: id, item: i.name, sen, at: now }; this.d.gifts.push(g);
    if (c.items.every(k => k.given >= k.sen)) c.status = 'funded';
    this.save(); return g;
  }
}
