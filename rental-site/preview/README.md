# Preview

The real website with a pretend server, so people can try it before launch. Everything runs in the visitor's browser: the listings, people, messages and bookings are samples, nothing is sent anywhere, and reloading starts over.

Build it with `npx vite build -c preview/vite.config.js` from `rental-site`. The result is in `preview/dist`.

- `server.js` answers what the Flask API would.
- `browser.js` stands in for the address bar, pop-ups and storage, because the preview runs inside another page.
- `vite.config.js` swaps those in while building. The website's own code is not changed.
- State borders in `states.json` are from us-atlas (US Census Bureau). Town positions are copies of the files in `backend/src/data`.
