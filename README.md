# Kilo Pay

An offline web app (PWA) for iPhone that tracks work paid per kilogram.

**Pay formula:** `kg × 1.3 = pay in ₪`

## Features
- **Log a work day:** enter kilograms and see the pay live. The date and time are saved automatically, and you can edit them later.
- **Pay sheets:** start a new sheet for each pay period. Old sheets are kept and you can switch between them.
- **Dashboard:** total pay, total kg, days logged, average per day, this week and this month, best day, a chart of the last 14 work days, and all-time totals.
- **Offline:** a service worker caches the app, so it works with no internet.
- **JSON backup:** export all sheets or one sheet to the Files app, and import with merge or replace.

All data is stored on the device (localStorage). Nothing is sent anywhere.

## Run locally
```bash
python -m http.server 8000
# open http://localhost:8000
```

## Install on iPhone
1. Host the app over HTTPS. The easiest way is GitHub Pages: in the repo go to **Settings → Pages → Deploy from branch → `main` / root**.
2. Open the Pages URL in **Safari** on the iPhone.
3. Tap **Share → Add to Home Screen**.
4. Open the app from the Home Screen once while online. After that it works offline.

> Export a JSON backup now and then. If the Home Screen app is deleted, iOS deletes its data too.

## Updating
After changing any file, bump `CACHE` in `sw.js` (for example `kilopay-v2`) so phones download the new version.
