# Women-only ride app: plan

> **App name:** **Nisa** (earlier working name: "Women Rides"). Check the trademark before launch, see section 1.
> **Publisher on Google Play:** Malik & Sons Packages (organisation account).
> **Written:** 16 Nov 2026. Prices are estimates from public price lists as I know them. **Check every price on the provider's website before you sign up.**

---

## 0. The idea in one paragraph

A rider (a woman) says where she is going and **offers a price**. Nearby drivers (also women) see the request. Each driver can **accept that price** or **send a higher counter-offer**. The rider sees all offers, with each driver's **price, rating and how many minutes away she is**, and picks one. They meet, the rider tells the driver a **4-digit trip PIN**, the trip starts, and the rider **pays cash** at the end. Both rate each other.

We copy only this *way of working* (offers, counter-offers, choosing by price, rating and arrival time), which is common to many ride apps. We do **not** copy inDrive's name, logo, colours, screens, icons or wording. The app has its own brand: placeholder colours are plum and coral, not green and black.

---

## 1. Name options (you choose)

| Option | Meaning | Note |
|---|---|---|
| **Saheli Go** | "Saheli" = female friend (Urdu/Hindi) | Warm and clear. "Saheli" is a common word, so check that the full name is free. |
| **Rahnuma** | "Guide, one who shows the way" | Unusual and easy to trademark. Less obviously about rides. |
| **Humsafar Her** | "Humsafar" = travel companion | Well known word (also a famous TV drama), so harder to own as a trademark. |
| **Sitara Rides** | "Sitara" = star | Friendly. Works in English and Urdu. |
| **Noor Ride** | "Noor" = light | Short. Suggests safety and light. |

**Before you pick:** search the name on Google Play, at IPO Pakistan (trademark office) and as a `.com`/`.pk` domain. When you have chosen, I rename the folder, app ID and screens.

---

## 2. How it works for riders

1. **Sign up:** phone number with an SMS code (OTP).
2. **Verify she is eligible:** photo of her CNIC (front and back) plus a short **live selfie video** ("liveness"). A verification company checks that the ID is real, that the face matches the ID photo and that the person is live (not a photo of a photo). See section 4. This happens **once**, usually in 2–5 minutes.
3. **Set pickup and drop-off:** current location or a pin on the map, plus saved places (Home, Work).
4. **Offer a fare:** the app suggests a fair price from the distance. She can change it, but not below a minimum (so drivers aren't insulted by silly offers).
5. **See driver offers:** live list. Each card shows name, photo, car, rating, number of trips, minutes away and price. Sort by **best overall / cheapest / closest / highest rated**. If nobody replies, she can **raise her offer**.
6. **Match:** she taps "Choose". All other offers close automatically.
7. **Trip:** live map of the driver coming. She sees the car number plate and the **trip PIN**. She gives the PIN to the driver; the driver types it in to start the trip. This proves she got into the right car.
8. **Pay cash** at the end. The app shows the agreed price, so there is no argument.
9. **Rate** the driver (1–5 stars, plus optional tags like "safe driving" and an optional report).

## 3. How it works for drivers

1. **Sign up:** phone OTP.
2. **Verify:** CNIC plus live selfie (same as riders) **plus**: driving licence, vehicle registration book/card, photo of the car (plate visible), and optionally a police character certificate. An admin (you, at first) approves the car documents in a simple admin page.
3. **Go online:** one switch. While online, the app shares her location (with a visible notification, see section 7).
4. **See requests:** nearby ride requests appear as cards: pickup → drop-off, distance, the rider's offer, the rider's rating.
5. **Accept or counter:** "Accept for PKR 450", or quick counter buttons (+10 %, +20 %) or her own price. An offer expires after about 60 seconds if the rider doesn't pick it.
6. **Navigate:** one tap opens Google Maps (or any navigation app) with directions. This is **free**, because we don't pay for navigation.
7. **Arrive → enter PIN → trip starts → complete.**
8. **Earnings:** today, this week, number of trips. Cash is collected directly from the rider.

---

## 4. Women-only verification (most important part)

**Rule:** we never trust a "I am a woman" tick-box and we never guess from a name or a photo. A person can use the app only when a **verification provider** has checked a **real government ID** and a **live selfie**, and the ID shows the sex that your eligibility policy allows. The result comes straight from the provider to our server, never from the phone, so it can't be faked by editing the app.

### Options (Pakistan)

| Provider | What it checks | Rough cost per person | Notes |
|---|---|---|---|
| **NADRA Verisys / biometric check** (via an approved partner bank, telco or reseller) | CNIC data straight from NADRA's records | Low (tens of rupees per check), but you need a business agreement | The strongest check in Pakistan. Takes weeks of paperwork. Good for **phase 2**. |
| **Shufti Pro** | ID document + face match + liveness, supports CNIC | about US$0.50–1.50 per check, often with a minimum monthly plan | Company with Pakistani roots; knows the CNIC format well. |
| **Didit** | ID + passive liveness + face match | Advertises a **free basic tier**; paid extras | Cheapest way to start. Check its CNIC support and limits. |
| **Sumsub / Veriff / Smile ID** | Same kind of checks | about US$0.80–2 per check, some have monthly minimums | Big international names. Usually more expensive for a small start. |

**My suggestion:** start with the cheapest provider that supports CNIC + liveness (test Didit and Shufti Pro with 5–10 real people). Add a NADRA check later when you have the business paperwork. **We should not keep copies of ID photos on our own servers.** The provider keeps them. We store only "approved / rejected", the date and the provider's reference number. That is safer and makes Google Play's Data safety form simpler.

### Decisions only you can make

1. **Eligibility policy.** Who counts as eligible? For example: "CNIC shows F". Pakistan's CNIC can also show "X" (Transgender Persons Act 2018). You must decide whether, and how, trans women are included, and **ask a lawyer**, because that Act has anti-discrimination rules. Write the policy down; it will be shown in the app and the privacy policy.
2. **Launch country and city.** I assume **Pakistan, one city first** (Lahore is used in the demo). The company is in Pakistan, so Pakistan is the natural start.
3. **Legal check on a women-only service.** Ask a Pakistani lawyer to confirm:
   - that a private company may offer a **women-only** transport service (Article 25(3) of the Constitution allows special provisions for women; the lawyer should confirm how this applies to a private business);
   - **provincial ride-hailing / transport rules** (registration of the platform, whether private cars may carry paying passengers, any permit for drivers);
   - **data rules** for storing CNIC numbers, selfies and location (PECA 2016, NADRA rules, the Personal Data Protection Bill if it has become law);
   - what records you must keep after an incident (trip logs for police requests).
   A one-off consultation is roughly PKR 50,000–200,000.

---

## 5. Safety features

| Feature | What it does | When |
|---|---|---|
| **Trip PIN** | Rider says a 4-digit PIN; the trip can't start without it. Stops "wrong car" mistakes. | MVP (already in the prototype) |
| **SOS button** | Big red button during a trip. Shows emergency numbers (15 police, 1122 rescue), sends the live location to her trusted contacts and alerts the admin. | MVP |
| **Share trip with a trusted contact** | Sends a link (SMS/WhatsApp) to a live page showing the car, driver and live location until the trip ends. | MVP |
| **In-app chat** | Rider and driver message each other **without seeing phone numbers**. | MVP |
| **In-app calls (number hidden)** | Internet call through the app (no phone numbers shared). | Phase 2 (using Cloudflare Realtime, cheap). Masked phone-number calls through Twilio etc. are expensive in Pakistan, so they are not planned. |
| **Ratings and blocking** | Both sides rate. A rider can **block** a driver (and vice versa) so they are never matched again. Low-rated accounts are reviewed. | MVP (blocking is in the prototype logic) |
| **Report an incident** | During or after a trip: choose the type (unsafe driving, harassment, wrong car, other), add text, then the admin queue. Serious reports suspend the other account at once until reviewed. | MVP |
| **Admin moderation page** | A private web page for you: approve driver documents, review reports, suspend or ban accounts, see trip history for a case. | MVP (simple), better in phase 2 |
| **Route-deviation / long-stop alert** | App asks "Are you OK?" if the car stops too long or leaves the route. No answer in 1 minute → contacts + safety team alerted. | MVP (moved up after research: route detours are a top complaint in Pakistan; already in the prototype) |
| **Women-only support line** | WhatsApp support number answered by a woman. | Your decision |

---

## 6. Technology choices (and why)

### The app: **React (web technology) wrapped as an Android app with Capacitor**, one app with two modes (Rider / Driver)

*Changed on 17 Nov 2026 (it was Expo / React Native before). Reason: your household apps already use Capacitor, and **10 Android APKs have been built on this PC with it.** Using the same toolchain means no new setup and proven Windows builds.*

- Works fully on **Windows** with the Android SDK and Java 21 you already have (same build steps as the household apps).
- The screens are built with React. They run **in the browser for previews** (important while the emulator can't run) and inside the Android app unchanged.
- The **ride rules are written once** (`core/`) and shared by the app, the local test server and, later, the Cloudflare backend.
- Native phone features come through Capacitor plugins: location (a foreground service for drivers while online), push notifications (Firebase), the camera for documents, and phone calls to 15 / 1122.
- **iPhone later:** Capacitor can build an iPhone app, but that needs a Mac or a cloud Mac build service (about US$0–30/month only while building). Not needed for Android launch.
- Alternatives considered: Expo / React Native (also fine, but a second toolchain to set up on this PC), Kotlin (Android-only), Flutter (a third language).
- **One app with two modes** instead of two apps: one Play listing, one review, one set of forms. Drivers see driver mode only after their documents are approved.

### Backend: **Cloudflare**, as **new, separately named projects**

Planned names (nothing is created until you say yes): `womenrides-api` (live), `womenrides-api-dev` (testing), D1 database `womenrides-db`, a separate Pages site `womenrides-legal` for the privacy policy and account-deletion page. **Repleni's projects are never touched.**

- **Workers:** the API (sign-in, ride requests, offers, ratings).
- **Durable Objects:** one "matching room" per area of the city. It keeps the online drivers and open requests in memory and pushes offers to phones instantly over a live connection (WebSocket). This is the real-time part.
- **D1 (database):** users, verification results, trips, ratings, reports.
- **Cost:** the Workers Paid plan is **US$5/month** and covers a pilot easily. The free plan might even be enough at the very start.

### Maps and routes

| Need | Cheap option (recommended) | Google option |
|---|---|---|
| Showing the map in the app | **MapLibre** (free library) + **OpenStreetMap** data as a Protomaps file stored on Cloudflare R2: about **US$0–5/month** | Google Maps SDK for Android: map display on Android is free; other SKUs cost money |
| Searching addresses | Geoapify / LocationIQ free tiers (a few thousand searches a day), then about US$0.5–1 per 1,000 | Places Autocomplete: about US$2.8 per 1,000 after the monthly free calls |
| Distance and time for fare suggestions | Straight-line distance × 1.3 (MVP, free), later a self-hosted OSRM router on a small server (about US$5–8/month) | Routes API: about US$5 per 1,000 after the free calls |
| Turn-by-turn navigation for drivers | **Open Google Maps / Waze app by a link: free** | same |

**Built into the prototype now (17 Nov 2026), free, no account, no API key:**
- **Map:** MapLibre + OpenStreetMap tiles from **OpenFreeMap** (free, allows commercial use, no sign-up). For launch, either keep OpenFreeMap (no uptime guarantee) or host our own map file on Cloudflare R2 (about US$0–5/month).
- **Road routes, distance and time:** **OSRM** public servers (`routing.openstreetmap.de`, backup `router.project-osrm.org`). These are **for testing only** (fair-use, no guarantee). Before launch: run our own OSRM with Pakistan map data on a small server (about US$5–8/month), or pay a routing service.
- **Address search and "what's at this pin":** **Photon** (`photon.komoot.io`), OpenStreetMap data, also fair-use for testing. Before launch: self-host, or use Geoapify / LocationIQ paid tiers.
- Our server calls these services, not the phone. Only map coordinates and search words are sent, never anything about the user. That also means we can switch provider later without changing the app.

Google's free monthly allowances changed in 2025 (per-product free call counts instead of the old US$200 credit). **The cheap stack keeps the map bill near zero during the pilot.** If OpenStreetMap address search turns out poor in your city, switch only the search part to Google.

### Push notifications
**Firebase Cloud Messaging: free.** Used for "a driver sent you an offer", "your driver has arrived" and similar notices. Needs a free Firebase project (I'll ask before creating it).

### Sign-in SMS (OTP)
Sending SMS codes to Pakistan costs money: roughly US$0.03–0.15 per SMS depending on the provider (local SMS aggregators are usually cheaper than Twilio). For 1,000 sign-ups, expect about US$30–150. WhatsApp OTP is an alternative.

### Payments
- **MVP: cash only.** The rider pays the driver directly. No payment company needed.
- **Google Play Billing does not apply to rides.** Play's Payments policy exempts **physical services** like transport.
- **Later, how you earn:** either a **commission** (for example 8–10 % per ride) or a **driver subscription** (for example a weekly fee). With cash rides the driver holds the money, so commission usually works as a prepaid driver wallet topped up through **JazzCash / Easypaisa**. ⚠️ **Policy check needed:** if drivers buy a subscription *inside the app*, we must confirm with Google that it counts as payment for a physical service and not a "digital" one. Topping up a wallet through JazzCash/Easypaisa outside Play is the common approach. I'll check the current policy text before building it.

---

## 7. Google Play requirements

- **Developer account:** organisation account "Malik & Sons Packages" (already exists). Organisation accounts **don't** need the "12 testers for 14 days" closed test that new personal accounts need. A closed test with real drivers is still a good idea.
- **Location permission:**
  - Riders: location **only while the app is open**.
  - Drivers: while "online", the app runs a **foreground service of type "location"** (a permanent notification "You are online"). This is the Android 14+ way. Play Console asks for a short **declaration and a video** showing this feature.
  - We **avoid "background location"** (`ACCESS_BACKGROUND_LOCATION`), because it needs a much harder review. If the driver goes offline or closes the app, tracking stops.
  - Show a clear in-app explanation ("prominent disclosure") before asking for location.
- **Data safety form:** we declare name, phone number, precise location, photos/videos (selfie, ID, sent to the verification provider), government ID result, ratings/reports and messages. Data is encrypted in transit and users can request deletion.
- **Account deletion:** a "Delete my account" button in the app **and** a public web page (on the separate `womenrides-legal` site) where people can ask for deletion without the app. Some trip and incident records may be kept for a set time for safety and legal reasons. The page must say this and say for how long.
- **Privacy policy** page (same legal site).
- **Reviewer access:** Google's reviewers can't pass a women-only ID check, so we give them **test accounts** that skip verification only on the review build, and explain this in "App access".
- **Audience:** 18+ only. Content rating questionnaire. No ads in the MVP, so no ads declaration needed.
- **Sensitive data policy:** ID and selfie collection is allowed for verification when clearly explained. It must be the provider's secure screen, and we must not reuse the data for anything else.

---

## 8. MVP vs later

**MVP (first launch, one city):** phone sign-up · ID + liveness verification · driver document upload + admin approval · offer/counter-offer/choose flow · live map · trip PIN · cash · ratings · block · SOS + trusted-contact sharing · in-app chat · incident report · admin page · push notifications · account deletion.

**Later:** in-app calls · scheduled rides · NADRA check · route-deviation alerts · driver wallet + commission or subscription · JazzCash/Easypaisa · Urdu interface (could also be MVP, your choice) · iPhone app · promo codes · multiple cities.

## 9. Rough timeline (AI-assisted build, you as the decision-maker)

| Weeks | What happens |
|---|---|
| 0–2 | You decide name, policy and city; lawyer consultation; try 2 verification providers |
| 2–6 | Real Android app (Expo), sign-in, verification, Cloudflare backend with live matching |
| 6–9 | Maps, trip screens, push, chat, SOS, sharing, admin page |
| 9–11 | Play listing, Data safety, privacy and deletion pages; testing with ~20 real women drivers |
| 12+ | Pilot in one part of one city |

So **about 3 months to a pilot**, if decisions come quickly. Finding women drivers is likely the slowest part, not the software.

## 10. Monthly running costs (pilot, a few hundred users)

| Item | Per month |
|---|---|
| Cloudflare Workers Paid (API, live matching, database) | US$5 |
| Maps (MapLibre + OSM on R2, free search tier) | US$0–5 |
| Push (Firebase) | US$0 |
| SMS codes | US$5–30 (depends on sign-ups) |
| ID + liveness checks | US$0–1.50 **per new user** (one-off per person) |
| Domain for the legal pages | about US$1 (US$10–15/year) |
| **Total** | **roughly US$10–45/month (about PKR 3,000–12,500)** plus the one-off verification cost per new user |

One-off: lawyer PKR 50k–200k; optional trademark filing; Google Play account already paid.

## 11. Honest earnings picture

- **First 3–6 months: expect about zero income.** The pilot is cash-only with no commission, to attract drivers. Many ride apps fail because there aren't enough drivers, and women drivers are rarer still. You will need to recruit drivers in person (colleges, women's groups, social media).
- Example with a **10 % commission** later (PKR, monthly, 30 days):
  - **Small:** 30 active drivers × 4 rides/day × PKR 450 = PKR 1.62 M of rides → **PKR 162,000 commission** (≈ US$580).
  - **Medium:** 150 drivers × 6 rides/day × PKR 500 = PKR 13.5 M → **PKR 1.35 M** (≈ US$4,800).
- Against that come support time, driver recruitment, marketing and possibly insurance.
- **A women-only competitor already exists:** VSisters (since June 2025, Lahore / Islamabad / Rawalpindi, cars and bikes, 10 % commission, about 460 drivers). Our edge has to be **visibly stronger safety** (hidden numbers, route watch, fare lock, answered reports) and a better app. See research/UX-RESEARCH.md. Large competitors exist, so the women-only safety promise has to be real and visible for this to work.

---

## 12. Decisions for you (please answer these)

1. **Name:** pick one from section 1 (or your own).
2. **Eligibility policy:** exact rule (e.g. CNIC sex "F"), and your position on CNIC "X" after legal advice.
3. **Launch city** (and which area for the pilot).
4. **Lawyer:** OK to book a consultation on the women-only service, ride-hailing rules and data storage?
5. **Verification provider:** OK for me to compare Didit and Shufti Pro? I won't sign up for anything without your yes.
6. **Languages:** English + Urdu at launch, or English first?
7. **Money model later:** commission or driver subscription?
8. **Cloudflare:** OK to create the new projects `womenrides-api-dev` (testing) and later `womenrides-api` / `womenrides-db` / `womenrides-legal` in your account? (Nothing created yet.)
9. **Firebase:** OK to create a free Firebase project for push notifications?
10. **Emulator:** do you want to turn on Windows Hypervisor Platform (admin + restart) so the Android emulator works? Otherwise we test on a real Android phone by USB.
11. **Support:** who answers safety reports, especially at night?

---

## 13. What exists today (this folder)

See **README.md** for how to try it, and **research/UX-RESEARCH.md** for what riders and drivers complain about in other apps and how each screen answers it.

- `core/`: the shared rules: fares (bike and car), eligibility, offers and counter-offers, matching, fare lock, trip steps (arrival location check, PIN, cancel reasons, free wait), ratings and tags, route watch, night sharing, chat privacy, report handling.
- `mock-server/`: a fake backend that runs only on your PC. It simulates moving cars, the ID-check partner, and SMS to trusted contacts.
- `app/`: the phone app screens (React), plus the safety-team console (`/admin`) and the family live-trip page (`/track/...`).
- `tests/`: **52 automatic tests** (double-click `run-tests.cmd`).

Nothing has been deployed, no accounts were created, and no secrets are stored.
