// All money is held as whole sen, never as decimals.
export const rm = s => (s < 0 ? '-' : '') + 'RM' + (Math.abs(s) / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function toSen(t) {
  const s = String(t ?? '').replace(/rm|\s/gi, '');
  if (!/^-?(\d{1,3}(,\d{3})+|\d+)(\.\d{1,2})?$/.test(s)) return null;
  const n = Math.round(parseFloat(s.replace(/,/g, '')) * 100);
  return Number.isSafeInteger(n) ? n : null;
}
