# Google Play submission sheet (Nisa)

Copy these answers into Play Console. Written 22 Nov 2026 for the pilot build. If a feature changes, update this sheet first.

## Store listing links
- Privacy policy: `https://<pilot-server>/legal/privacy.html`
- Account deletion (web, no app needed): `https://<pilot-server>/legal/delete-account.html`
- Terms: `https://<pilot-server>/legal/terms.html`

## App content
| Question | Answer |
|---|---|
| Target audience | 18 and over only |
| Ads | No ads |
| Content rating | Fill the questionnaire: no violence, no sexual content, users can talk to each other (in-app chat, phone numbers hidden), shares location |
| News app | No |
| Government app | No |
| Financial features | None in the app (cash rides; Captains top up by EasyPaisa outside the app) |
| Health | No |
| Login for review | Give the reviewer a test phone number + PIN: make them in the Safety console ("Google reviewer accounts") |

## Data safety
All data is **encrypted in transit** (HTTPS). Users **can ask for deletion** (in the app: Account → Delete account, or the web page). Nothing is sold, and nothing is used for ads.

| Data type | Collected | Shared | Why | Optional? |
|---|---|---|---|---|
| Phone number | Yes | No | Account, sign-in, safety | Required |
| Name (first name) | Yes | No | Shown to the other person on a trip | Required |
| Approximate + precise location | Yes | No | App functionality (pickup, live trip, SOS), safety | Required for drivers; riders can type addresses |
| Photos (CNIC, selfie, driver documents) | Yes | **Yes, with Didit** when the automatic check is on (identity verification service provider) | Fraud prevention, security, account management (women-only check) | Required |
| Government ID number (CNIC) | Yes (kept only as a one-way code + last 4 digits) | Yes, with Didit when the automatic check is on | Fraud prevention | Required |
| Messages (in-app chat) | Yes | No | App functionality, safety reports | Optional |
| Contacts (trusted contacts the user types in) | Yes | No | Safety (trip link, SOS by SMS) | Optional |
| Purchase history (Captain top-ups) | Yes | No | Account management | Drivers only |
| App info and performance (crash/error reports) | Yes | No | Analytics (fixing errors) | Required |
| Device IDs (push token) | Yes | No | Notifications | Optional |

Photos are also read by Cloudflare Workers AI (our own server provider, zero data retention) to pre-check the CNIC; that is processing on our behalf, not sharing.

Note on "shared": Google counts a service provider that processes data on our behalf (Cloudflare servers, Firebase notifications) as **not** shared. Didit processes ID photos for us as a service provider too. If in doubt, declare it as shared, because that is the safer answer.

## Permissions to explain
- **Location (foreground only):** the app shows its own explanation before Android asks (`LocationNotice` in `app/src/gps.jsx`). No background location, so no background-location form.
- **Camera:** taking CNIC, selfie and document photos.
- **Notifications:** ride offers, driver arrived, SOS for staff phones.
- The **SMS helper app** (`sms-relay/`) is NOT published on Play. It runs only on the founder's own phone (it uses SMS permissions, which Play restricts).

## Before pressing "Send for review"
1. Pilot server deployed and `/api/health` answers.
2. Signed bundle built: `node scripts/build-release.mjs https://<pilot-server>` → `release/women-rides-<version>.aab`.
3. Upload to **Internal testing** first, then closed testing with real women drivers.
4. Reviewer test account made in the Safety console and written in "App access".
5. Screenshots (phone): onboarding, home, booking, offers, live trip, safety.
