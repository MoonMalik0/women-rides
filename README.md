# Nisa: start here

Nisa is a women-only ride app (earlier working name: "Women Rides"). The rider offers a price, drivers accept or counter, and the rider chooses. Every rider and driver is ID-verified as a woman.

- **[PLAN.md](PLAN.md):** the full plan, costs, timeline and **the decisions only you can make** (section 12).
- **[research/UX-RESEARCH.md](research/UX-RESEARCH.md):** what people complain about in inDrive and in Pakistani ride apps (harassment through phone numbers, asking for more money, route detours, ignored complaints) and how our app answers each one.

## How to try it

1. Double-click **`run-prototype.cmd`**. A black window opens (leave it open). The first time it takes a minute to install. Then your browser shows **three phones side by side** (Ayesha the rider, Sana and Fatima the drivers).
2. Use the menu above each phone to switch to anyone: a bike driver, an unverified rider, or a driver waiting for approval.
3. **Safety console ↗** opens the safety team's page. **New sign-up ↗** opens a fresh phone for signing up (the SMS code is shown on screen: 123456).
4. **Reset demo** starts again from scratch.

To run the automatic tests: double-click **`run-tests.cmd`** (95 tests).

The maps are **real** (OpenStreetMap, free, no account). You can search any address in Lahore, use your current location, or drop a pin on the map. Fares use the real road distance, and cars drive along real roads. This needs internet.

## Try it on a real Android phone

1. Phone and PC on the **same Wi-Fi**.
2. Double-click **`run-for-phone.cmd`** (leave it open). If Windows asks to allow Node.js on **private networks**, choose Allow.
3. Install **`release/nisa-test.apk`** on the phone: copy it over by USB or Google Drive, open it, and allow "install unknown apps" when Android asks. It is a test build, not from Play.
4. Open **Nisa** on the phone, then tap **Open a demo account** (or sign up with code 123456).

The test app talks to your PC's address on the Wi-Fi. If your PC's address changes (new router or network), run **`build-apk.cmd`** again to make a new APK.

## Every flow you can try

| Who | Flow |
|---|---|
| New rider | Welcome → phone → SMS code → first name → CNIC front/back → live selfie → "Checking your ID" → **You're verified!** |
| New driver | Same, then: bike or car → vehicle details and plate → licence, registration, vehicle photo → code of conduct → "We're checking your documents" (approve her in the Safety console) |
| Rider | Home (map, nearby drivers, Home/Work shortcuts) → **Where to?** → bike or car → offer a fare (with a "how quickly will drivers answer" meter) → note for driver → **live offers** (sort by best, cheapest, closest, top rated; raise the offer) → confirm (fare locks) → **check your ride** (plate, car, name, then PIN) → live trip (car moves on the map) → pay cash → rate with tags / block / report |
| Driver | Go online (pickup distance, auto-offline time) → requests with route preview → accept, or counter +10% / +20% / own price → navigate (opens Google Maps) → "I've arrived" (**only works near the pickup**) → enter rider's PIN → complete → collect cash → rate → earnings (7-day chart, rides-kept %) |
| Safety | SOS (call 15 / 1122, alert safety team + contacts) · share live trip by SMS · auto-share at night · **route watch** ("Are you OK?") · chat that **hides phone numbers** and closes 30 min after the trip · report (case number, reply time, timeline, call back) · block · cancel with reasons |
| Family | The SMS link opens a live trip page (driver, car, plate, live location). It stops when the trip ends. |
| Safety team | Live alerts, report cases (review / warn / remove account), ID checks and driver documents to approve, live trips with demo tools (make a car detour or stop), the SMS outbox, a people list |
| Account | Saved places, light/dark mode, delete account (Play requirement), sign out |

**Try route watch:** start a trip, then in the Safety console press **Detour** on the live trip. Within seconds the rider gets "Are you OK?". If nobody answers for a minute, her contacts get an SMS (shown in the console's outbox).

## What is NOT done yet (on purpose)

- The PC prototype fakes SMS, the ID check and payments. The Cloudflare pilot does them for real (see "Launch services" below).
- In-app card payments: cash and EasyPaisa top-ups only.
- English only for now. Urdu is planned before launch.
- The pilot server runs on Cloudflare (see below). Secrets live only in the git-ignored `.secrets/` folder and `.dev.vars`; never commit them.

## Folder map

| Folder | What it is |
|---|---|
| `core/` | The ride and safety rules (shared by the app, the test server, and later Cloudflare) |
| `android/` | The Android app project (Capacitor) |
| `scripts/` | `build-apk.mjs` builds the test APK |
| `app/` | The phone app screens, safety console and live-trip page |
| `mock-server/` | A fake backend that runs only on your PC |
| `tests/` | Automatic tests |
| `research/` | User research and how it shaped the design |

## Testing alone on one phone (demo robots)

The prototype server has "demo robots" (switch them off in the safety console, or start the server with `DEMO_BOTS=off`):
- Ride as **Ayesha**: demo drivers nobody is using (Sana, Fatima, Zainab) send offers within a few seconds, then drive to you, start, finish and rate the trip. They reply in chat.
- Drive as **Sana / Fatima / Zainab**: robot riders **Nida** and **Sadia** send you nearby requests. Make an offer and they choose you. At the pickup they send their trip PIN in chat.
- A demo person counts as "real" while a phone or browser has it open (and for 60 seconds after), so robots never act for you.
- Safety console on the phone: open `http://<PC address>:8787/admin` in Chrome.

## Launch features (private beta)

- **SAFE-LAUNCH promo:** riders tap "Have a promo code?" before finding a driver. 100% off, up to PKR 400 a ride, one per rider, first 30 rides in total. The server checks every code. The Captain still earns her full fare; the part we cover is owed to her.
- **Launch zone:** rides only start and end inside the zone in `core/zone.js`. The current outline is a PLACEHOLDER around Punjab University New Campus, so confirm your real zone. Riders whose phone is outside see the waitlist instead of the ride screen.
- **Waitlist:** sector plus an optional phone number. Signed-in people use their account number. It shows "You're #N in your sector" and an "Invite friends" button.
- **Payouts tonight:** in the safety console (`http://<PC address>:8787/admin`), the **SAFE-LAUNCH payouts** panel lists each Captain, her EasyPaisa number (set in her Account, defaults to her login number) and what's owed. "Copy list" gives a text summary. "Mark paid" records it and tells the Captain.
- **Service area:** rides work anywhere in Lahore. To go back to the campus-only beta, start the server with `LAUNCH_ZONE=campus` (or set that variable on the Worker). With the zone on, the console's **Zone check: off** skips the phone's location check, but the server still only accepts rides inside the zone.

## Pilot server on Cloudflare (free plan)

The real pilot runs the same rules as the PC prototype, in "live" mode, on Cloudflare's free plan:

- `cloud/worker.js`: the Worker serves the safety console (`/admin`) and trip links (`/track/...`) and passes `/api/*` to one Durable Object (`Hub`). It saves everything in the Durable Object's built-in storage and pushes each phone its screen over a WebSocket.
- `mock-server/routes.js`: the API, shared by the PC server and the Worker.
- **Sign-in**: phone number + 6-digit PIN (no paid SMS). The PIN is stored only as a salted hash. After 5 wrong PINs the account is locked for 15 minutes. Staff can reset a PIN from the console after checking the CNIC in person.
- **Women-only check**: in person at the sign-up desk. The app shows a check code, and staff approve it in the console. Captains bring their licence, registration and vehicle.
- **Captains' location**: the phone sends it while online (the app must stay open). A Captain whose phone stops sending for 3 minutes goes offline.
- **Admin**: the console needs the admin password. Demo tools, robots and reset are switched off.
- **Secrets** (never in files): `ADMIN_PASSWORD` and `PIN_PEPPER`, set with `npx wrangler secret put`. Local testing uses `.dev.vars`, which is git-ignored.

Commands:
- `npm run cloud:dev`: run the pilot server locally at http://127.0.0.1:8791
- `npm run cloud:deploy`: build and deploy (needs a Cloudflare login)
- `node scripts/build-apk.mjs https://<worker-address>`: builds `release/nisa-pilot.apk`

### Launch services (22 Nov 2026)

- **Real SMS from the helper phone:** trusted-contact trip links, SOS and route-watch alerts, and sign-up codes are sent from the founder's own SIM by the helper app (`sms-relay/`, built with `node scripts/build-relay.mjs https://<pilot>` into `.secrets/`). On that phone: allow SMS, then tap **Start sending Nisa SMS**. It checks every 15 s and starts again after a restart. Staff see masked numbers and never see sign-up codes.
- **Sign-up code by SMS:** set the Worker var `PHONE_CHECK=sms`. New numbers then need the SMS code before choosing a PIN, but **only while the helper phone is on**. If that phone is off for 5 minutes, sign-up falls back to checking the number at the desk, so nobody gets stuck.
- **Automatic ID check (Didit):** set the secrets `DIDIT_API_KEY`, `DIDIT_WORKFLOW_ID` and `DIDIT_WEBHOOK_SECRET`. In Didit's console, point the webhook at `https://<pilot>/api/kyc/didit`. She is approved only if Didit approves, the card says **F**, and the card number matches the CNIC number she typed. Otherwise the in-person check by staff stays, and she can always choose "send photos" instead. Without the secrets, nothing changes.
- **Free AI pre-check of CNIC photos:** when she sends her photos, Cloudflare Workers AI (free daily allowance, Llama 4 Scout, no data kept) reads the card and flags problems for staff: Gender M, odd last digit, number or name different from what she typed, under 18, expired, photo of a screen, selfie without exactly one real face. Staff still decide. It runs in the background; if the AI is busy or out of free credit, staff simply check by eye. Turn off with Worker var `PRECHECK=off`.
- **Own map servers:** Worker vars `ROUTER_URL` (OSRM) and `GEOCODER_URL` (Photon). For map tiles, set the build vars `VITE_MAP_STYLE_LIGHT` / `VITE_MAP_STYLE_DARK`. The public free servers stay as backup.
- **Location notice:** the app explains why it needs location before Android asks (Google Play rule).
- **Play bundle:** `node scripts/build-release.mjs https://<pilot>` gives `release/nisa-<version>.aab`, signed with the upload key in `.secrets/`. No JDK 21? It uses Android Studio's Java with a newer cached Gradle automatically (`scripts/java-env.mjs`).
- **Play answers** (Data safety, permissions, reviewer login): `research/PLAY-SUBMISSION.md`.

### Staying inside the free plan (Nov 2026)

Free plan per day: 100,000 requests and 100,000 storage row writes (Cloudflare docs).
- **Saving:** only changed records are written (one row each: `u:` people, `t:` trips, `r:` requests, `s:` sign-ins, `m:` lists). Ride steps are saved together every 1.5 s; money, sign-in and staff actions at once. One full ride ≈ 37 rows (tests/live.test.js).
- **Clock:** an in-memory 5 s clock while people are connected; a backup alarm only once a minute (each alarm is a row write).
- **Live screens:** pushed only to the people affected; ride-request lists reach Captains at most once a second; each Captain sees the nearest 8 requests (map lines for 3). Phones' "ping" is answered automatically (not billed).
- **Map lookups** are answered by the Worker, not the Hub. The pickup road route is looked up after the match is answered.
- **Housekeeping** every 10 min: closed requests leave after 1 h; map lines are dropped from trips after a day; trips leave memory after 8 days (kept in storage under `x:`).
- **Load test** (local copy, offline maps, 50 Captains + 150 riders riding non-stop): 355 rides in 2 minutes, about 14 requests per ride.
