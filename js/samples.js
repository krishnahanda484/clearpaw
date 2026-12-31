// Made-up vet bills, drawn on the spot, so anyone can try the checks without a real document.
const C = 'KLINIK HAIWAN CONTOH';
const rows = [['Consultation', 1, 60], ['Blood test', 1, 140], ['X-ray', 1, 95], ['Antibiotics', 2, 45.5]];
export const SAMPLES = [
  { id: 'good', name: 'Untouched bill', note: 'Everything matches', no: 'KHC-2077', rows },
  { id: 'altered', name: 'Altered bill', note: 'One digit pasted over', no: 'KHC-2078', rows, forge: true },
  { id: 'reused', name: 'Reused bill', note: "Already used for Oyen", no: 'KHC-2041', rows: [['Consultation', 1, 60], ['X-ray', 2, 90], ['Leg splint', 1, 240], ['Pain relief', 1, 85], ['Ward', 3, 70]] }
];
export function drawBill(s) {
  const c = document.createElement('canvas'); c.width = 860; c.height = 640 + s.rows.length * 52; const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fbfaf7'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#26262b'; g.textBaseline = 'alphabetic';
  const T = (t, x, y, f, a = 'left') => { g.font = f; g.textAlign = a; g.fillText(t, x, y); }, F = '27px Arial, Helvetica, sans-serif', B = 'bold 30px Arial, Helvetica, sans-serif', rule = y => g.fillRect(50, y, 760, 2);
  T(C, 430, 82, 'bold 40px Arial, Helvetica, sans-serif', 'center'); T('12 Jalan Contoh, 47300 Petaling Jaya', 430, 122, F, 'center'); T('Tel: 03-5550 0147', 430, 158, F, 'center');
  T('Invoice No: ' + s.no, 50, 226, F); T('Date: 28/12/2026', 810, 226, F, 'right'); rule(250);
  T('Description', 50, 290, B); T('Qty', 460, 290, B, 'right'); T('Price', 620, 290, B, 'right'); T('Amount', 810, 290, B, 'right'); rule(308);
  let y = 356, sum = 0;
  for (const [n, q, p] of s.rows) { T(n, 50, y, F); T(String(q), 460, y, F, 'right'); T(p.toFixed(2), 620, y, F, 'right'); T((q * p).toFixed(2), 810, y, F, 'right'); sum += q * p; y += 52; }
  rule(y - 22); T('Total RM', 50, y + 30, B); T(sum.toFixed(2), 810, y + 30, B, 'right');
  T('Paid at counter: nil', 50, y + 96, F); T('Thank you', 430, y + 150, F, 'center');
  // Make it look scanned: a slight tilt, then grain. The pasted digit goes on after that, as a forger would do it.
  const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const h = o.getContext('2d', { willReadFrequently: true }), tilt = .006; h.fillStyle = '#fbfaf7'; h.fillRect(0, 0, o.width, o.height); h.setTransform(1, tilt, -tilt, 1, 3, -2); h.drawImage(c, 0, 0); h.setTransform(1, 0, 0, 1, 0, 0);
  const im = h.getImageData(0, 0, o.width, o.height), a = im.data; let r = 7; const u = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < a.length; i += 4) { const n = (u() + u() + u() - 1.5) * 34; a[i] += n; a[i + 1] += n; a[i + 2] += n; } h.putImageData(im, 0, 0);
  if (s.forge) { const t = sum.toFixed(2); g.font = B; const w = g.measureText(t).width, d = g.measureText('0').width, x0 = 810 - w, X = v => Math.round(v - tilt * (y + 20) + 3), Y = v => Math.round(y + 4 + tilt * v - 2), k = Math.round(d) + 3; h.putImageData(h.getImageData(X(x0 + 2 * d) - 1, Y(x0 + 2 * d), k, 32), X(x0) - 1, Y(x0)); }
  return o;
}
