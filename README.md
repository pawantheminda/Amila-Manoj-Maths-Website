# Amila Manoj maths website

## Run it in VS Code

1. Install Node.js 22.13 or newer from https://nodejs.org.
2. In VS Code choose **File > Open Folder** and pick this folder.
3. Open **Terminal > New Terminal** and type `npm install`. This is needed only once.
4. Copy `.env.example` to a new file named `.env` and write a password of 12 letters or more after `ADMIN_PASSWORD=`.
5. Type `npm start` (or press F5), then open http://localhost:3000.

Everyone logs in at http://localhost:3000/account.html. Students use their WhatsApp number. Sir types the user name `sir` and the password from step 4, and goes to his page, http://localhost:3000/admin.
Press Ctrl+C in the terminal to stop. After changing `server.js` or `.env`, stop and start again. Other files only need a page refresh.

Live Server or double-clicking a file shows the pages, but accounts, Zoom links and payment work only with `npm start`.

## What is where

| File | What it does |
| --- | --- |
| `public/details.js` | Class times, prices, phone numbers, bank account and settings. Start here |
| `public/index.html` | Home page. Anyone can see it |
| `public/account.html` | Log in for students and sir. Create account, for students only |
| `public/classes.html` | A student's classes, countdowns and Zoom buttons |
| `public/pay.html`, `public/thanks.html` | Payment |
| `public/style.css` | Colours and layout |
| `admin.html`, `public/admin.js` | Sir's page: payments, Zoom links, students |
| `server.js` | Accounts, enrolling, Zoom links and payments |
| `data` | Made by the site. Holds students' details, payments and slips |

## How it works

- Sir's login ends after 12 hours, when he presses **Log out**, or when the site restarts. A student login never opens `/admin`.
- After 10 wrong tries for `sir`, wait 15 minutes. Restarting the site also clears this.
- Class times, physical classes and prices need no login. An account is needed only to enrol.
- One WhatsApp number makes one account. A student can enrol in as many grades as they like.
- The Zoom button opens 15 minutes before the class. Until then the link is not in the page at all. Sir pastes the links on `/admin`.
- Settings in `public/details.js`: `openMinutesBefore`, `enrolFee` (empty means free) and `feeBeforeZoom` (off).
- If a student forgets their password, sir presses **New password** on `/admin` and sends it on WhatsApp.
- Empty details show as `[...]`. Before going live, set `showMissing` to `false`.

## Card payment

1. Sir applies at https://payments.lk. Approval usually takes a few working days.
2. Put the test key from Dashboard > Developers in `.env`.
3. Pay with a test card from https://payments.lk/developers. Expiry 01/39 is approved and 05/39 is declined.
4. On payments.lk, add the webhook address `https://YOUR-SITE/api/webhook` and copy its secret to `.env`.
5. When it all works, change to the live key and the live webhook secret.

## Bank transfer

payments.lk does not document bank transfer, so the site does it. The student sends the money, then adds a photo of the slip. Sir looks at it on `/admin` and presses **Mark as paid**. Check that the money is in the account first, because a slip can be faked.

## Put it online

The host must run Node.js, use https and keep the `data` folder between restarts. HTML-only hosting is not enough. Back up `data` often. Never put `data` or `.env` on GitHub (`.gitignore` already keeps them out).

## Tests

`npm test` checks accounts, sir's login (visitors and students are refused on every admin address), enrolling, Zoom links and payments against a stand-in for payments.lk.

The font is Lexend, licence in `public/fonts/OFL.txt`.
