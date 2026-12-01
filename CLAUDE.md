# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

LA PLAGE: pre-order shop for Vietnamese beachwear, live at laplage.store. Plain HTML, CSS and JavaScript with no build step, no framework and no bundler. Vercel deploys `main` (static files plus one serverless function in `api/`); `vercel.json` only sets `cleanUrls`, so `/admin` serves `admin.html`.

## Run and test

```bash
python3 -m http.server 4321        # then open http://localhost:4321 (must be http: pages fetch data/*.json)
```

There are no tests, linters or package scripts. `package.json` only lists `nodemailer` for `api/send.js`. To check changes:
- Syntax: `node --check main.js`; ES modules in `portal/` need `node --input-type=module --check < portal/admin.js`.
- In a browser (Playwright): the Firebase SDK is imported from `https://www.gstatic.com/firebasejs/10.12.2/*`. To test accounts, orders or admin offline, route those URLs to a local `node_modules/firebase/*` copy, and route `firebase-config.js` to a stub whose `projectId` starts with `demo-`. `portal/firebase.js` then connects to the Firebase emulators (auth 127.0.0.1:9099, firestore 127.0.0.1:8080) whenever the page runs on localhost. Run `firebase emulators:start --only auth,firestore --project demo-<anything>` with this repo's `firestore.rules`, and put the test admin's email into the rules' `isAdmin()` list.

## Cache-busting convention

Every `<script>`/`<link>` carries `?v=N` (e.g. `main.js?v=63`). When you change a JS or CSS file, bump its `?v=` in every HTML page that loads it. Modules imported from other modules (`import './auth-form.js'`) have no version, and Vercel revalidates them.

## Architecture

**Home and shop pages.** On the redesign branch, `index.html` is the home page (hero, line tiles, lookbook, story, pre-order sign-in; no product grid) and `shop.html` (`/shop`) is the collection page: grid, filters (`?line=lagon|maree|bundle`, `?type=shorts|tees`, `?q=` search) and the product page (`#product/<handle>`; old `index.html#product/…` links redirect there). Both use `home.css` + `home.js`, render from `data/products.json`, and open pre-orders through `window.laPlagePreorder` (`portal/site.js`). `styles.css` and `portal/portal.css` are still loaded for tokens and the account/pre-order forms. The older layout below (`main.js`, `intro.js`, `ocean.js`, `piece3d.js`) is what `main` serves, plain deferred scripts sharing no modules:
- `i18n.js` (in `<head>`, not deferred) picks EN/VI and swaps text before `main.js` runs, translating content added later as it appears.
- `intro.js` plays the opening animation (`window.laPlageIntro` promise).
- `ocean.js` is the WebGL ocean background.
- `piece3d.js` (`window.LaPlage3D`) turns a product cut-out into a tiltable WebGL piece.
- `main.js` renders everything product-related from `data/products.json` (rows per line, Sea/Sand collection panels, featured glass row, the product "spotlight" view), plus the smooth scrolling and the menu loader. A `laplage:view` CustomEvent (`detail.index`) opens a product from anywhere. `#product/<handle>/<colour-slug>` deep-links to a piece.

**Accounts and orders (`portal/`, ES modules)**, loaded by `portal/site.js` on the shop page and directly by `account.html`, `admin.html`, `contact.html`, `live.html` and `unsubscribe.html`:
- `firebase.js`: SDK setup, shared helpers (`esc`, `fmtVND`, `STATUSES`), `loadProducts()`, and the login mapping. Customers sign in with their email, which Firebase stores as `<email with @ → _at_>@members.laplage.app` (`loginEmailFor`). Admins sign in with their real Gmail.
- `auth-form.js` is the one sign-in/sign-up form, used everywhere including `/admin`.
- `site.js` is the pre-order overlay.
- `pay.js` holds the payment panel and the order code `LP-XXXXXX`, derived from the Firestore doc id.
- `admin.js` (+ `admin-messages.js`) is the admin panel. `live.js` is the admin-only live sales screen.
- Firestore collections: `users`, `orders`, `subscribers`, `messages`.

**Emails**, sent through three separate paths:
- `api/send.js`, a Vercel function. The browser only says *what* happened (`type`: order, contact, paid, status, reply, test, plus an `idToken`). The function re-reads the Firestore record with the caller's own permissions and builds the email itself. It sends through Gmail SMTP or Resend, depending on Vercel env vars (see its header comment). `portal/emails.js` is its client.
- `portal/notify.js` sends admin alerts via Web3Forms and ntfy.sh, configured in `firebase-config.js`.
- `portal/mailing.js` handles the mailing list (`subscribers`).

## Values that must agree across files

`firestore.rules` is the real enforcement. The client values only decide what pages show. After changing the rules, they must be republished by hand in the Firebase console (`ACCOUNTS-SETUP.md`).
- **Admin emails:** `firebase-config.js` `ADMIN_EMAILS`, `firestore.rules` `isAdmin()`, and the `ADMIN_EMAILS` default in `api/send.js`.
- **Shipping:**
  - Rules allow Ho Chi Minh City at 0 ₫ and Hanoi/Hue at 50,000 ₫, with total = subtotal − discount + shipping.
  - `firebase-config.js` has `SHIPPING_FEE` and `SHIPPING_FEE_OTHER`.
- **Order statuses:** `STATUSES` in `portal/firebase.js` and the status lists in `firestore.rules`. New orders must start as `awaiting payment`. `cancelled` orders stay in the data but should be excluded from counts and money totals (admin uses `live()` / `activeOrdersOf()`).
- **Payment methods:** `bank`, `qr`, `cash` (`firebase-config.js` `PAYMENT` and the rules).

## Content data

**`data/products.json`**, one entry per piece:
- `category` is the *line*, keyed to `categories`: `maree` → Marée, `lagon` → Shoreline, `riva` → Soleil (resting). Rows follow the order of `categories` (dearest line first) and sort pieces by price, highest first.
- `collection` is the Sea/Sand panel it appears in (`sea` or `sand`).
- `"hidden": true` rests a piece: it stays in the data so past orders still resolve, but the shop and order form skip it.
- `colors` (optional) gives a piece several colourways, each with its own `image`/`cutout`. Orders record the chosen `color`.
- `cutout` is a transparent webp used everywhere a piece floats; `image` is the 1200×1500 version on white.

**`data/colour-guide.json`** feeds `colour-guide.html` (`guide.js`) and the product view's "Pattern & colours" panel, matched by `product` + `color`. **`data/land.json`** is the map for `live.html`.

## Copy and language

When you change English text on a customer page, update its key in `i18n.js` (`T` for plain strings, `H` for strings with inline tags), or that line stays English in Vietnamese mode. Brand voice kept in English on purpose: LA PLAGE, product, line (Shoreline, Marée) and colour names. The admin pages (`admin.html`, `live.html`) are English only and don't load `i18n.js`. Prices are in VND; the shop says "pre-order", never "buy" or "in stock".
