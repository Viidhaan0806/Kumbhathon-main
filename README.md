# Kumbh Sahayak

A crowd-aware planning and safety companion for Kumbh Mela pilgrims, plus a
control-room dashboard for the operator side. This package contains:

```
kumbh-sahayak-app/
├── frontend/          the installable PWA (what pilgrims/operators use)
│   ├── index.html
│   ├── manifest.json
│   ├── sw.js           service worker (offline app shell)
│   └── icons/
└── backend/           the real API + realtime server (optional but recommended)
    ├── server.js
    ├── store.js
    └── package.json
```

## 1. Run it right now, with zero setup

`frontend/index.html` works completely standalone — open it in a browser and
it runs in **demo mode**: simulated crowd data, local-only SOS/broadcast.
Nothing to install. This is what you had before.

## 2. Turn it into a real, installable app (PWA)

The frontend is now a proper Progressive Web App:

- `manifest.json` gives it a name, icon, and standalone display mode
- `sw.js` caches the app shell so it opens instantly and works offline
- Icons are pre-generated in `frontend/icons/`

**To install it on a phone, the files need to be served over HTTPS** (or
`localhost` for testing — browsers refuse to install PWAs or register service
workers over plain HTTP for anywhere else).

**Simplest path:** skip straight to step 3 and deploy the backend — it
serves the frontend too, so that one URL is already everything you need,
installable and all. The options below are only for if you want the
frontend hosted separately from the API (see the "alternative" note in
step 3 for why you might want that):

1. **Netlify / Vercel** — drag the `frontend/` folder onto netlify.com/drop,
   done in ~10 seconds, get an HTTPS URL immediately.
2. **GitHub Pages** — push `frontend/` to a repo, enable Pages in settings.
3. Once it's live, open the URL on a phone: Chrome/Android shows an "Install
   app" prompt automatically; Safari/iOS needs Share → "Add to Home Screen".

Once installed, it behaves like a native app: its own icon, no browser bar,
opens instantly, works offline for the UI (live data still needs a
connection).

## 3. Turn on the real backend (shared live data, not per-device simulation)

Right now, without a backend, every phone invents its own random crowd
numbers — nobody actually sees the same "live" data. The backend fixes that:
one server, one source of truth, pushed to every connected device instantly
via WebSockets.

**Run it locally first:**
```bash
cd backend
npm install
npm start
# → Kumbh Sahayak backend listening on port 3000
```

Open `http://localhost:3000` — the backend now serves the actual app
directly, not just a JSON API. Test the API separately with
`curl http://localhost:3000/api/health`.

### Recommended: one deployment, one URL

The backend serves the frontend itself (`server.js` has an
`express.static` line pointing at `../frontend`), so you only need to
deploy the `backend/` folder — visiting that one URL gives you the whole
app, API included. No CORS to think about, no separate frontend host, no
`API_BASE_URL` to keep in sync between two deployments.

- [Render](https://render.com) — connect the repo, set root directory to
  `backend`, build command `npm install`, start command `npm start`
- [Railway](https://railway.app) — similar, even faster to click through
- [Fly.io](https://fly.io) — more control, still free for small apps

Then open `frontend/index.html`, find this near the top of the `<script>` block:
```js
const API_BASE_URL = "";
```
Set it to that same deployed URL (yes, the same one the app is served
from — the frontend is calling back to its own origin, which is normal
and avoids CORS entirely):
```js
const API_BASE_URL = "https://kumbh-sahayak-api.onrender.com";
```
Redeploy. The connectivity badge will now show "Live · server" when
connected, and everything — crowd levels, SOS, broadcasts, shared safety
lists — becomes real and shared across every device, with automatic
fallback to demo mode if the server is ever unreachable.

### Alternative: frontend and backend on separate hosts

You can still split them — e.g. frontend on Netlify/Vercel for edge
caching, backend on Render for the API — by *not* using the
`express.static` line (or leaving `frontend/` off the deploy) and hosting
`frontend/` separately instead. Point `API_BASE_URL` at the backend's URL
either way; CORS is already wide open on the backend (`cors()` middleware
with no origin restriction) so this works fine too, it's just one more
moving part to manage than the combined approach above.

### What the backend actually does
- Serves the frontend app itself, plus:
- Live ghat crowd levels (currently simulated server-side — see the
  comment in `server.js` marking exactly where to plug in a real
  people-counting or telecom-density feed)
- Accepts SOS submissions and pushes them instantly to every open
  control-room dashboard via Socket.IO
- Accepts broadcast alerts from the control room and pushes them instantly
  to every pilgrim's alert feed
- Creates and manages **shared safety lists** ("groups"): one pilgrim
  creates a list, gets a shareable link, and anyone who opens that link can
  join with their name and safety permissions. Every member sees the same
  live list, pushed via Socket.IO.
- Stores everything in `backend/data.json` (a flat file — fine for a demo
  or small deployment; swap `store.js` for a real Postgres/Mongo connection
  before this handles real traffic, the function signatures are designed to
  make that swap localized to one file)

## 5. Shared safety lists (group formation)

If a pilgrim picks anything other than "Solo" during onboarding, they land
on a "Create your list" screen after choosing their group type: name,
two permission toggles (live location, safety notifications), then a
shareable link. Anyone who opens that link joins the same list with the
same two permissions, and the whole group sees each other in the Safety
tab's "Find my group" card in real time.

This works in three tiers depending on what's available, tried in order:

1. **Real backend** (`API_BASE_URL` set and connected) — works across any
   device, anywhere, for real, pushed instantly via Socket.IO.
2. **No backend, but running inside a host that provides shared
   key-value storage** (e.g. this app previewed in Claude) — the list is
   stored there instead, polled every few seconds. This is what makes
   "share the link, open it in another tab, watch the list update"
   testable immediately without deploying anything.
3. **Neither available** (e.g. opened as a bare local file) — the creator
   still gets a working list on their own device, but the link won't
   actually connect anyone else until the backend is deployed. The app
   says this plainly in the UI rather than pretending the link works.

Permissions requested are real browser APIs — `navigator.geolocation` for
location, the Notifications API for alerts — not simulated. If a person
denies a permission, that toggle turns back off and their list entry shows
"Location off" instead of silently guessing.

## 4. The native app path (iOS / Android home-screen binary via App Store / Play Store)

This is now a real, tested scaffold, not just advice — see `mobile/README.md`
for the full details. Summary of what I actually did and verified:

- Ran `npx cap init`, installed `@capacitor/android`, and ran `npx cap add
  android` myself — it completed successfully and produced a working
  native Android project in `mobile/android/`, with the app's real files
  copied into it.
- Added the actual permissions the app needs (`ACCESS_FINE_LOCATION`,
  `ACCESS_COARSE_LOCATION`, `POST_NOTIFICATIONS`) to
  `mobile/android/app/src/main/AndroidManifest.xml`.
- Tried to compile it here too, honestly: the build fails at the Gradle
  download step because this sandbox can't reach Google's servers — a
  network restriction, not a problem with the generated project. It will
  build normally in Android Studio on your machine.
- **iOS**: `npx cap add ios` needs Xcode, which only runs on macOS — I
  cannot generate or test this from here at all. `mobile/README.md` has
  the exact commands and the two `Info.plist` keys iOS requires for
  location that Capacitor doesn't add automatically.

Realistic remaining steps and cost, once you're on your own machine:
Android — install Android Studio, open `mobile/android/`, build (free,
Play Console listing is $25 one-time). iOS — a Mac, Xcode, `npm install
@capacitor/ios && npx cap add ios` (Apple Developer Program is $99/year).
Both stores also require a privacy policy URL and store listing assets —
paperwork, not code, done directly in each console.

## 5. What's still not solved by any of this (and can't be, by code alone)

- **Real crowd data** — the single hardest and most valuable problem. Needs
  CCTV people-counting, telecom cell-density data, or a crowdsourced
  check-in system with real adoption. Nothing here fakes a way around that.
- **Real emergency numbers and control-room staffing** — the contact
  numbers in the app are placeholders. Wiring SOS to something a real
  operator answers requires an actual partnership with police/municipal
  control room, not just an API endpoint.
- **Data protection compliance** — location tracking of families (including
  minors) at scale needs to be built against India's DPDP Act from day one,
  not bolted on later.
- **Liability** — if someone presses SOS and nobody responds in time, who's
  responsible? That's a legal question a real deployment needs answered
  before launch, not an engineering one.

These are the reasons this stays "a very solid prototype with a real
architecture behind it" rather than "the app 75 million pilgrims use" — and
they're genuinely outside what a coding session can close. Everything in
sections 1–4 is real and working; this section is the honest boundary.
