# UI / UX review: what's left before the UI pass

Reviewed 21 Nov 2026 on the PC prototype (`node mock-server/server.js`), at phone size (375×812, Android touch emulation), dark and light mode. Accounts used: Ayesha (rider), Sana (driver), Mehwish (rider, not verified).

## What already works end to end

- Rider: home → Where to (saved places, popular campus places) → bike / car with fares → offer a fare (+/-, quick raises, promo, note) → live offers (sort, raise, timer) → confirm with fare lock → "Check your ride" (plate, car, PIN) → live trip with route watch → pay cash → stars + tags → report link.
- Driver: online card, today's earnings, rating, request card with route preview, accept / counter +20 / +40 / own price.
- Safety tab: trusted contacts, auto-share (at night / always / off), emergency numbers.
- Account: saved places, appearance (phone / light / dark), language note, support.
- Light mode looks finished, and its map shows streets.

## Status (21 Nov 2026, second pass)

Fixed and checked at phone size: 1, 2, 3, 4, 5, 6, 7, 8 (labelled as prototype-only; the pilot already uses the hand/desk check), 9, 10, 11 (app text, page title, README, PLAN; the folder name, git repo and SMS-relay Android package ID are left as they are, because renaming those breaks installs and links). Still open: 12 (greeting), and everything under "Missing features".

The black dark-mode map had two causes: the stock dark map is nearly black (now recoloured), and the map sometimes didn't draw until it was moved (now it asks for a redraw until loaded).

## Problems found (fix in the UI pass)

| # | Where | Problem | Suggested fix |
|---|---|---|---|
| 1 | Welcome → "I want to ride" | With location off (or outside the zone) the first screen is "We're not in your area yet". A new person can't sign up, look around or see prices. | Let people sign up and verify first; show the zone/waitlist only when they try to book. Ask for location with a short "why" screen before the browser prompt. |
| 2 | Rider home | The zone gate hides the entire home screen (map, Where to, everything). | Keep home visible with a banner "Rides start inside PU New Campus" and disable only the book button. |
| 3 | Dark mode map (home, ride sheet, driver request) | Map tiles are almost black: streets and labels barely visible. | Use a lighter dark style (grey roads, readable labels) or keep a light map card in dark mode. |
| 4 | Trip screen | The floating SOS button covers the last line of text ("Chat closes 30 min after the trip") and sits on top of the action row when scrolled. | Reserve bottom space for SOS (padding-bottom ≈ 88px) or move SOS into the top bar on the trip screen. |
| 5 | Toasts | Toasts appear over content just above the tab bar (e.g. "Thanks! Ratings help…" covering Emergency numbers); top toasts cover the map header. | One toast position, above the tab bar with its own space, auto-hide in 3–4 s, swipe to dismiss. |
| 6 | Bottom tab bar | Inactive tabs are icons only (rider: list, shield, person; driver: wallet, shield, person). New users won't know what "list" or "wallet" is. | Show short labels on all tabs (Ride, Activity, Safety, Account / Drive, Earnings, Safety, Account). |
| 7 | Offers list | "Best match" (Sana, PKR 280) is ranked above a cheaper offer (Fatima, PKR 270) with no explanation. | Add a one-line reason on the badge ("Highest rated, 4 min away"). |
| 8 | Verify screen | Says "Photos go straight to our verification partner" (CNIC + live selfie), but the Cloudflare pilot verifies **in person at the sign-up desk** with a check code. The pilot screens and the prototype screens tell different stories. | Decide the launch method, then make one honest Verify flow (in-person desk now, partner later). |
| 9 | Driver home | No map: drivers can't see where requests are or the zone. | Small map of the zone with request pins above the list. |
| 10 | Rate screen | The two safety tips at the bottom use tiny text and icons that are hard to read. | Minimum 13px text and 16px icons; or one tip line. |
| 11 | Branding | The app says **Nisa**, but the browser/tab title, README, folder, SMS-relay package and test APK name still say "Women Rides". | Finish the rename once the name is final (PLAN.md §12.1). |
| 12 | Greeting | "Good morning" while the app says "Night mode is on" (5 am). Both correct, but they read oddly together. | Use "Good evening/night" until 6 am, or drop the time-of-day greeting. |

## Missing features / content (not just polish)

- **Urdu** (and right-to-left layout): nothing yet; planned before launch. Plan the UI for RTL now (icons, alignment, number formats).
- **Real map tiles at scale:** the demo uses free OpenStreetMap servers, which aren't allowed for a production app. A tile provider is needed before launch.
- **Pilot sign-in screens** (phone + 6-digit PIN, in-person check code) exist only in "live" mode; review them separately against the Cloudflare server.
- **Push notifications, real SMS, ID provider, payments:** waiting on decisions in PLAN.md §12.
- **Accessibility:** no check yet for font scaling (Android "large text"), screen reader labels on icon-only buttons, or colour contrast of the purple-on-dark text.
- **Empty and error states:** not reviewed: no internet, server down, GPS denied mid-trip, no drivers answer before the timer ends.
- **Performance:** the app bundle is 1.5 MB of JavaScript (420 KB zipped) in one file; split the map library and admin console out so the first screen loads faster on cheap phones.

## Emulator notes

- The old `Nisa_Test` emulator lived on `F:\AndroidEmulator`, which no longer exists. `Repleni_Test` (Android 16) works.
- Building the APK fails: this PC has only Java 25 (inside Android Studio), and Gradle 8.14 needs Java 17 or 21. Install Temurin JDK 21, then run `node scripts/build-apk.mjs http://localhost:8787` and `adb reverse tcp:8787 tcp:8787`.
- Chrome on the emulator still shows its first-run "accept Terms" screen.
