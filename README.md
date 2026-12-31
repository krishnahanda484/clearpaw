# ClearPaw

Donors pay for one exact line on a rescue animal's vet bill. The bill is read and checked in the visitor's own browser, then a person phones the clinic before any gift is accepted.

**Live demo:** https://clearpaw.vercel.app

Made for the [PetFinder.my AI Fur Good](https://www.kaggle.com/competitions/petfinder-ai-fur-good) contest. Not run by PetFinder.my. The animals, clinic and payments in the demo are made up, and no money moves.

## Run it

Needs [Node.js](https://nodejs.org) 20.11 or later. The site itself has no build step and nothing to install.

```
node serve.mjs
```

Then open http://localhost:8123.

## Test it

```
npm test                 # rules, sums and bill reading
npm install
npm run test:browser     # the whole site in a real browser
```

The browser test expects Microsoft Edge on Windows. For another system, change `executablePath` in `tests/e2e.mjs` to your Edge or Chrome.

## What is where

| File | What it does |
|---|---|
| `js/scan.js` | Prepares the photo and reads its text with Tesseract.js |
| `js/parse.js` | Turns the text into items, tax and total |
| `js/checks.js` | Checks the sums, currency and reuse |
| `js/copies.js` | Finds characters that match almost pixel for pixel |
| `js/store.js` | Rules for review, gifts and payment, kept in browser storage |
| `js/samples.js` | Draws the made-up sample bills |
| `js/app.js` | The pages |
| `notebook/` | The analysis behind the pasted-character check, with its cost estimate |

## The pasted-character check

On 218 test receipts it flagged 22 of 35 forged ones and none of 172 untouched ones. It also flagged 9 of 11 real receipts that had been edited digitally. On photos shrunk to 75% it found only 3 of 35 forgeries. These are Malaysian shop receipts, not vet bills. A flag is a reason to phone the clinic, never proof of fraud.

The receipts are not included here. The notebook uses [Find it again!](https://www.kaggle.com/datasets/nikita2998/find-it-again-dataset) on Kaggle. To run it elsewhere, set the environment variable `FINDIT` to the dataset folder.

## Before real use

Bills and gifts are saved in one browser only. A live service needs a payment provider, sign-in for reviewers, a shared list of used bills, and the rules in `store.js` enforced on a server.

## Licence

MIT for this code. Tesseract.js is under Apache 2.0: see `NOTICE.txt` and `licenses/`.

Built with the help of an AI assistant (Claude).
