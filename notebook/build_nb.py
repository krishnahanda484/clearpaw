"""Builds the public Kaggle notebook. Run: python build_nb.py"""
import nbformat as nbf
C = []
md = lambda s: C.append(nbf.v4.new_markdown_cell(s.strip()))
py = lambda s: C.append(nbf.v4.new_code_cell(s.strip()))

md("""
# ClearPaw: spotting pasted digits on rescue bills

**ClearPaw** lets donors pay for one exact line on a rescue animal's vet bill. Before a bill opens for gifts, the site reads it, checks the sums, checks whether it was used before, and looks for **pasted characters**. Then a person phones the clinic. Live demo: [clearpaw.vercel.app](https://clearpaw.vercel.app).

This notebook builds and tests the pasted-character check, then works out what the service costs to run.

**What you will find**

1. A hidden shortcut in the data: the file format alone gives away which receipts are forged. We remove it.
2. A check with no training and one cut-off, set on the training and validation receipts only. It caught 22 of 35 forged test receipts and wrongly flagged none of the 172 untouched ones.
3. A cover-up test, which shows that the check mostly reacts to the forgery itself.
4. Where it fails, above all on resized photos.
5. A cost estimate you can change.

**Limits, up front.** These are Malaysian shop receipts, not vet bills. The test set holds only 35 forgeries, and we scored several ideas on it (listed in section 7), so treat the test result as a good guide and not as a clean final exam.
""")
md("""
## 1. The data

*Find it again!* (Martínez Tornés et al., ICDAR 2023) has 988 scanned receipts from the SROIE set. People altered 163 of them by hand, mostly by copying a digit from elsewhere on the same receipt. We use the authors' own train, validation and test split.
""")
py("""
import os, io, csv, ast, glob, struct, time, collections
import numpy as np, pandas as pd, cv2, matplotlib.pyplot as plt
from PIL import Image
from numba import njit
from concurrent.futures import ThreadPoolExecutor
from sklearn.metrics import roc_auc_score
csv.field_size_limit(10**9); cv2.setNumThreads(1)
INK, SOFT, BLUE, ORANGE = '#191919', '#666666', '#257de0', '#f47230'
plt.rcParams.update({'font.size': 11, 'axes.spines.top': False, 'axes.spines.right': False, 'axes.edgecolor': '#c8c8c8', 'text.color': INK,
                     'axes.labelcolor': SOFT, 'xtick.color': SOFT, 'ytick.color': SOFT, 'axes.titlelocation': 'left', 'axes.titleweight': 'bold', 'figure.dpi': 110})
ROOT = os.environ.get('FINDIT') or [os.path.dirname(p) for p in glob.glob('/kaggle/input/**/train.txt', recursive=True)][0]

rows = []
for split in ('train', 'val', 'test'):
    for r in csv.DictReader(open(f'{ROOT}/{split}.txt', encoding='utf8', errors='replace')):
        path = f"{ROOT}/{split}/{r['image']}"
        if not os.path.exists(path): continue                      # one listed image is missing from the download
        boxes, kinds, what = [], set(), set()
        try: ann = ast.literal_eval(r['forgery annotations'])
        except Exception: ann = None
        if isinstance(ann, dict):
            reg = ann['regions']; reg = list(reg.values()) if isinstance(reg, dict) else reg
            for g in reg:
                a, s = g['region_attributes'], g['shape_attributes']
                if a.get('Original area') == 'yes': continue        # the place a digit was copied from
                boxes.append(tuple(int(s[k]) for k in ('x', 'y', 'width', 'height')))
                m = a.get('Modified area'); kinds |= set(m if isinstance(m, dict) else [str(m)]); what.add(str(a.get('Entity type')))
        rows.append(dict(split=split, image=r['image'], path=path, forged=int(r['forged']), edited=r['digital annotation'] == '1', boxes=boxes, kinds=kinds, what=what))
df = pd.DataFrame(rows)
df['part'] = np.where(df.split == 'test', 'test', 'dev')            # dev = train + validation
df.groupby('split', sort=False).agg(receipts=('image', 'size'), forged=('forged', 'sum'), digitally_edited_but_real=('edited', lambda s: int((s & (df.loc[s.index, 'forged'] == 0)).sum())))
""")
md("""
## 2. A shortcut that would fool a model

The forged files were saved by different software from the real ones. We compare the *names of the PNG file sections*, without opening a single picture.
""")
py("""
def sections(path):
    b = open(path, 'rb').read(); i, out = 8, []
    while i + 8 <= len(b):
        n, = struct.unpack('>I', b[i:i + 4]); t = b[i + 4:i + 8].decode('latin1')
        if not out or out[-1] != t: out.append(t)
        i += 12 + n
    return '-'.join(out)
df['sections'] = [sections(p) for p in df.path]
dev, test = df[df.part == 'dev'], df[df.part == 'test']
rate = dev.groupby('sections').forged.mean()                        # learned on dev only
leak = roc_auc_score(test.forged, test.sections.map(rate).fillna(dev.forged.mean()))
print(f'AUC on test from file sections alone: {leak:.3f}   (0.5 = guessing, 1.0 = perfect)')
""")
md("""
A model fed these files could look excellent and know nothing about forgery. So every receipt first goes through the same steps the website uses: flatten to grey, shrink only if a side is over 2,400 pixels, and save once as JPEG at quality 92.
""")
py("""
def grey(path):
    im = Image.open(path).convert('RGBA'); page = Image.new('RGBA', im.size, 'white'); page.alpha_composite(im); return np.array(page.convert('L'))
def prepare(r, how='main'):
    g = grey(r.path); f = min(1, 2400 / max(g.shape)) * (.75 if how == 'small' else 1)
    if how == 'cover':                                              # hide the forged spots
        for x, y, w, h in r.boxes: g[max(0, y - 6):y + h + 6, max(0, x - 6):x + w + 6] = int(np.median(g))
    if f < 1: g = cv2.resize(g, None, fx=f, fy=f, interpolation=cv2.INTER_AREA)
    return cv2.imdecode(cv2.imencode('.jpg', g, [cv2.IMWRITE_JPEG_QUALITY, 85 if how == 'small' else 92])[1], 0), f
""")
md("""
## 3. Two simple baselines

**Flag nothing** is right 84% of the time and catches no one, so accuracy is the wrong measure here. We report forgeries caught and real receipts wrongly flagged.

**Do the numbers contradict each other?** We test whether cash minus total equals change, using the receipt text that comes with the data.
""")
py("""
import re
amounts = lambda s: [round(float(x.replace(',', '')) * 100) for x in re.findall(r'(?<![\\d.])(?:\\d{1,3}(?:,\\d{3})+|\\d+)\\.\\d{2}(?!\\d)', s)]
def numbers(path):
    f = path[:-4] + '.txt'
    if not os.path.exists(f): return None
    L = [l.strip().upper() for l in open(f, encoding='utf8', errors='replace') if l.strip()]
    def get(yes, no):
        out = []
        for i, l in enumerate(L):
            if re.search(yes, l) and not re.search(no, l): out += (amounts(l) or (amounts(L[i + 1]) if i + 1 < len(L) else []))[-1:]
        return out
    total = get(r'\\bTOTAL\\b|AMOUNT DUE|\\bNETT?\\b', r'QTY|ITEM|GST|TAX|EXCL|DISC|SAV|SUB'); cash = get(r'\\bCASH\\b|TENDER|\\bPAID\\b|PAYMENT', r'CASHIER|CHANGE|BILL|SALE'); change = get(r'\\bCHANGE\\b', r'EXCHANGE')
    return None if not (total and cash and change) else not any(abs(a - b - c) <= 5 for a in cash for b in total for c in change)
num = dev.path.map(numbers); ok = num.notna()
pd.DataFrame({n: dict(receipts=int(m.sum()), could_be_checked=int((m & ok).sum()), contradiction=int((num[m & ok] == True).sum())) for n, m in (('forged', dev.forged == 1), ('real', dev.forged == 0))}).T.assign(share=lambda t: (t.contradiction / t.could_be_checked).map('{:.0%}'.format))
""")
md("""
Most receipts cannot be checked this way, and among those that can, real ones show almost as many contradictions as forged ones. The website still does the sums, because they are easy for a person to confirm, but they are not a forgery detector.

**Neural networks.** In a separate run we trained two segmentation networks on the training receipts plus made-up pastes. They scored close to guessing, so they are not used.

| Network | Validation AUC | Test AUC | Points at the forgery (test) |
|---|---|---|---|
| MobileNetV3-Large | 0.51 | 0.61 | 3% |
| EfficientNetV2-S | 0.54 | 0.56 | 9% |

With 94 forged receipts to learn from, that is not surprising. *These four numbers are quoted from that run and are not recomputed here.*
""")
md("""
## 4. The check: is one character nearly identical to another?

On a real scan, paper grain, ink and pixel position differ everywhere, so two printed 6s are never quite the same. A digit copied from the same bill nearly is.

1. Find dark shapes the size of characters.
2. Compare each one with every shape of almost the same size, allowing a shift of one pixel.
3. Record the lowest difference, divided by the contrast of the character.

There is nothing to train. The website runs the same steps in JavaScript, on the visitor's own phone or computer.
""")
py("""
def shapes(g):
    _, b = cv2.threshold(g, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU); s = cv2.connectedComponentsWithStats(b)[2][1:]; H, W = g.shape
    x, y, w, h, a = s.T
    return s[(h >= 12) & (h <= 90) & (w >= 6) & (w <= 90) & (a >= 15) & (x > 1) & (y > 1) & (x + w + 2 < W) & (y + h + 2 < H)][:, :4].astype(np.int64)
@njit(nogil=True, cache=False)
def nearest(g, c, cap=.5):
    n = len(c); H, W = g.shape; best = np.full(n, 9.); mate = np.full(n, -1)
    for i in range(n):
        x, y, w, h = c[i]; m = (w + 2) * (h + 2); s = 0.; q = 0.
        for v in range(y - 1, y + h + 1):
            for u in range(x - 1, x + w + 1): z = float(g[v, u]); s += z; q += z * z
        sd = max(0., q / m - (s / m) ** 2) ** .5
        if sd < 25: continue                                        # too faint to judge
        for j in range(n):
            X, Y, w2, h2 = c[j]
            if i == j or abs(w - w2) > 1 or abs(h - h2) > 1 or (abs(x - X) < 3 and abs(y - Y) < 3): continue
            for sy in range(-1, 2):
                for sx in range(-1, 2):
                    a, b = X + sx - 1, Y + sy - 1
                    if a < 0 or b < 0 or a + w + 2 > W or b + h + 2 > H: continue
                    lim = (min(cap, best[i]) * sd) ** 2 * m; e = 0.
                    for v in range(h + 2):
                        for u in range(w + 2): d = float(g[y - 1 + v, x - 1 + u]) - float(g[b + v, a + u]); e += d * d
                        if e >= lim: break
                    if e < lim: best[i] = (e / m) ** .5 / sd; mate[i] = j
    return best, mate
def look(r, how='main'):
    g, f = prepare(r, how); c = shapes(g); best, mate = nearest(g, c); B = [[int(v * f) for v in b] for b in r.boxes]
    on = np.array([any(x < X + w2 + 4 and X < x + w + 4 and y < Y + h2 + 4 and Y < y + h + 4 for X, Y, w2, h2 in B) for x, y, w, h in c] or [False])
    hit = np.array([on[i] or (mate[i] >= 0 and on[mate[i]]) for i in range(len(c))]) if len(c) else np.zeros(0, bool)
    return dict(n=len(c), best=best, hit=hit, lowest=float(best.min()) if len(c) else 9.)
nearest(np.zeros((40, 40), np.uint8), np.array([[5, 5, 8, 14]])); R = {}; t = time.time()
with ThreadPoolExecutor(os.cpu_count()) as ex:
    for how in ('main', 'small', 'cover'):
        part = df if how != 'cover' else df[(df.forged == 1)]
        R[how] = pd.Series(list(ex.map(lambda r: look(r, how), part.itertuples())), index=part.index)
print(f'{sum(map(len, R.values()))} images in {time.time() - t:.0f} s')
""")
md("""
## 5. One cut-off, set on training and validation receipts

The picture shows the closest match on each training and validation receipt.
""")
py("""
CUT, MIN_SHAPES, MAX_SHARE = .08, 25, .20
low = R['main'].map(lambda q: q['lowest']); D = df.part == 'dev'
bins = np.arange(0, .42, .02); fig, ax = plt.subplots(2, 1, figsize=(8.6, 4.8), sharex=True)
for a, m, col, name in ((ax[0], D & (df.forged == 1), ORANGE, 'Forged receipts'), (ax[1], D & (df.forged == 0) & ~df.edited, BLUE, 'Real, untouched receipts')):
    a.hist(low[m].clip(upper=.41), bins=bins, color=col, rwidth=.9); a.set_title(f'{name} ({int(m.sum())})', fontsize=11); a.set_ylabel('receipts'); a.axvline(CUT, color=INK, lw=1.2)
ax[0].text(CUT + .004, ax[0].get_ylim()[1] * .9, 'cut-off 0.08', va='top'); ax[1].set_xlabel('difference between the two most similar characters (lower = more alike)')
fig.suptitle('Forged receipts often hold two nearly identical characters', x=.01, ha='left', fontweight='bold'); plt.tight_layout(); plt.show()
""")
md("""
Real receipts almost never fall below 0.12, so the exact cut-off hardly matters between about 0.05 and 0.12. We use **0.08**.

Two safety rules stop unfair flags. With fewer than 25 readable shapes, the check says it could not run. If more than 20% of the characters have a twin, the bill is probably a computer-made file, where repeats are normal, so it is set aside for a person.
""")
py("""
def flagged(q): k = int((q['best'] <= CUT).sum()); return q['n'] >= MIN_SHAPES and 0 < k <= MAX_SHARE * q['n']
F = {h: s.map(flagged) for h, s in R.items()}
def ci(k, n):                                                       # Wilson 95% range
    if not n: return '-'
    p, z = k / n, 1.96; c = (p + z * z / 2 / n) / (1 + z * z / n); h = z * ((p * (1 - p) / n + z * z / 4 / n / n) ** .5) / (1 + z * z / n)
    return f'{k}/{n} = {p:.0%}  [{max(0, c - h):.0%} to {c + h:.0%}]'
def line(part, how):
    m = df.part == part; f = F[how]; fo, un, ed = m & (df.forged == 1), m & (df.forged == 0) & ~df.edited, m & (df.forged == 0) & df.edited
    c = [i for i in df.index[fo] if f[i]]; spot = np.mean([R[how][i]['hit'][R[how][i]['best'].argmin()] for i in c]) if c else np.nan
    return {'forged, caught': ci(int(f[fo].sum()), int(fo.sum())), 'right spot': f'{spot:.0%}', 'untouched, wrongly flagged': ci(int(f[un].sum()), int(un.sum())), 'real but digitally edited, flagged': ci(int(f[ed].sum()), int(ed.sum()))}
T = pd.DataFrame({'train + validation': line('dev', 'main'), 'TEST': line('test', 'main'), 'TEST, resized to 75% and JPEG 85': line('test', 'small')}).T
pd.set_option('display.max_colwidth', 60)
for name, r in T.iterrows(): print(name, '|', ' | '.join(f'{k}: {v}' for k, v in r.items()))   # also in the run log
T
""")
md("""
**The "false alarms" are informative.** The data's authors marked some real receipts as digitally edited before the forgery work began. The check flags most of those too. They are not forgeries, but someone did edit the file, which is what a reviewer would want to know.

## 6. Is it really looking at the forgery?

We cover every forged spot with plain paper and run the check again. If it were using some other trace, it would still flag these receipts.
""")
py("""
C = pd.DataFrame({p: {'forged, as they are': ci(int(F['main'][m].sum()), int(m.sum())), 'same receipts, forged spots covered': ci(int(F['cover'][m].sum()), int(m.sum()))} for p, m in (('train + validation', D & (df.forged == 1)), ('TEST', ~D & (df.forged == 1)))}).T
for name, r in C.iterrows(): print(name, '|', ' | '.join(f'{k}: {v}' for k, v in r.items()))
C
""")
md("""
Most flags disappear. The few that stay may come from copied characters outside the marked boxes, or from other edits; we did not check each one.

## 7. What it misses

CPI = copied from the same receipt, CUT = something removed, IMI = typed to imitate the print, PIX = pixels painted by hand, CPO = copied from another document.
""")
py("""
X = df[D & (df.forged == 1)].assign(caught=F['main'][D & (df.forged == 1)])
kind = pd.DataFrame([{'type of forgery': k, 'receipts': int(m.sum()), 'caught': int(X.caught[m].sum())} for k in ('CPI', 'CUT', 'IMI', 'PIX', 'CPO') for m in [X.kinds.map(lambda s: k in s)]]).set_index('type of forgery')
kind['share'] = (kind.caught / kind.receipts).map('{:.0%}'.format); kind
""")
md("""
A receipt can hold more than one type, so the rows overlap. Training and validation receipts only.

**Known weak spots**

- **Resized photos.** Shrinking blends the pixels and hides the match (last row of the table in section 5). Messaging apps often shrink photos, so the site asks for the original.
- **Edits without copying.** Typed digits, erased lines and material from another document leave no twin on the page.
- **Tight pastes.** A digit cut without any margin can fall just past the cut-off.
- **Paper forgeries.** Print an altered bill, photograph it again, and every character is new. We expect the check to miss this; we have no data to measure it.
- **Vet bills.** All the data here are shop receipts. We have not measured how often the check catches a forged vet bill.

**How often we looked at the test set.** We scored two neural networks, an exact-match version of this check (25 of 35 caught, but it breaks as soon as a file is saved as JPEG), two early cut-offs, and this final version. The cut-off itself came only from training and validation receipts.

That is why **no bill opens for gifts until a person has phoned the clinic**, whatever the checks say. A flag moves a bill up the queue. It never accuses anyone.
""")
md("""
## 8. What it costs, and what it could raise

Reading and checking run on the visitor's device, so **there is no inference bill**. What remains is hosting, payment fees and people's time.

| Input | Value | Where it comes from |
|---|---|---|
| Hosting | US$20 a month, 1 TB transfer included | [Vercel Pro](https://vercel.com/pricing) |
| Shared bill list and sign-in | US$25 a month, 250 GB and 100,000 users included | [Supabase Pro](https://supabase.com/pricing) |
| Download for a first bill check | 4.5 MB | measured on the live site |
| Online banking fee (FPX) | RM1.25 a payment | [Billplz](https://main.billplz.com/pricing), free plan |
| US$1 | RM4.19 | mid-December 2026 |
| Visitors who give | 1.6% | M+R Benchmarks 2026, as quoted by NonProfit PRO; mostly US charities |
| Average gift | RM30 | **our assumption**; no Malaysian figure found |
| Reviewer time | 15 minutes a bill, bills of RM500 | **our assumption** |

The live demo has no shared database and takes no real payments. The table prices the service it would become.
""")
py("""
USD, HOST, DATA, MB, FEE, BILL, MINUTES = 4.19, 20, 25, 4.5, 1.25, 500, 15
def month(users, rate, gift, fixed=(HOST + DATA) * USD, checks=1.0):
    gifts = users * rate; raised = gifts * gift; fees = gifts * FEE
    return {'gifts': round(gifts, 1), 'raised (RM)': raised, 'payment fees (RM)': fees, 'reaches clinics (RM)': raised - fees, 'hosting (RM)': fixed, 'inference (RM)': 0, 'left after all costs (RM)': raised - fees - fixed, 'transfer (GB)': users * checks * MB / 1000, 'reviewer hours': raised / BILL * MINUTES / 60}
S = {'cautious (0.5% give RM20)': (.005, 20), 'middle (1.6% give RM30)': (.016, 30), 'hopeful (3% give RM40)': (.03, 40)}
print('Per 1,000 active users in a month, on paid hosting'); display(pd.DataFrame({k: month(1000, *v) for k, v in S.items()}).T.round(1))
for k, (r, g) in S.items(): print(f'{k}: covers paid hosting from {int(np.ceil((HOST + DATA) * USD / (r * (g - FEE)))):,} users a month')
""")
py("""
U = np.array([250, 500, 1000, 2000, 5000]); fig, ax = plt.subplots(figsize=(8.6, 3.8)); y = [month(u, .016, 30)['reaches clinics (RM)'] for u in U]
ax.bar(range(len(U)), y, color=BLUE, width=.55); ax.axhline((HOST + DATA) * USD, color=INK, lw=1.2); ax.text(-.42, (HOST + DATA) * USD + 45, f'paid hosting, RM{(HOST + DATA) * USD:.0f}')
for i, v in enumerate(y):
    if i > 1: ax.text(i, v + 35, f'RM{v:,.0f}', ha='center')
ax.set_xticks(range(len(U)), [f'{u:,}' for u in U]); ax.set_xlabel('active users in a month'); ax.set_ylabel('RM a month'); ax.set_ylim(0, max(y) * 1.1); ax.set_title('Gifts after payment fees, middle case'); plt.tight_layout(); plt.show()
""")
md("""
**Reading the table**

- **Cost per 1,000 users is about RM189 on paid hosting**, all of it fixed. At 10,000 users it is about RM19 per 1,000, because the plans still have room.
- **In the cautious case, paid hosting costs more than the gifts bring in** at 1,000 users. A small rescue should start on free hosting plans. They have limits: Supabase's free plan, for example, pauses a project after a week without use.
- **The scarce resource is people.** In the middle case, a reviewer spends about 15 minutes a month for each 1,000 users, and that grows with every bill.
- **Who pays for hosting?** Gifts for a bill line go to the clinic, minus the payment fee. Hosting should come from an optional tip at checkout or a sponsor, and never quietly out of a gift.

The rates and gift sizes are the least certain inputs. Change them in the cell above.

## 9. Summary

A small, explainable check beat two neural networks on this data, costs nothing per bill, and can show a reviewer exactly which characters match. It catches one common kind of forgery, on files that have not been resized. It is a reason to pick up the phone, not a verdict.

*Data: Find it again! (Martínez Tornés et al., 2023), built on SROIE (ICDAR 2019). This notebook was written with the help of an AI assistant (Claude).*
""")
nb = nbf.v4.new_notebook(cells=C, metadata={'kernelspec': {'name': 'python3', 'display_name': 'Python 3', 'language': 'python'}, 'language_info': {'name': 'python'}})
import os
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'clearpaw.ipynb')
nbf.write(nb, OUT)
print(len(C), 'cells')
