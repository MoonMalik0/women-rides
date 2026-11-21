# What riders and drivers complain about, and what we do about it

Research date: 16 Nov 2026. Sources are listed at the end. Survey numbers are old or small, so treat them as signals, not exact figures.

## 1. What goes wrong today

### In fare-bargaining apps (public reviews of inDrive)
| Problem people report | How often it comes up |
|---|---|
| A driver accepts a price, then **asks for more money** at pickup, or asks the rider to cancel | The most common complaint |
| **Last-minute cancellations** and long waits | Very common |
| **"Driver has arrived"** shows when she hasn't, and arrival times are wrong | Common |
| Riders also cancel late or **argue about the price** (drivers' side) | Common |
| **Support gives canned replies**; complaints are closed without action | Common |

### Women's safety in Pakistani ride-hailing
- **Phone numbers are the main way harassment happens.** Drivers called or WhatsApped women **after** the ride, asked for addresses "to send gifts", passed a number to friends, and told a caller the rider's drop-off.
- **Pressure during the ride:** personal questions, asking to "wait together", inappropriate content shown on a phone.
- **Route detours** on lonely roads. One woman jumped from a moving bike.
- **Complaints don't get answered:** no reply, a case closed without action, and in one case **the driver contacted the woman to ask why she complained**. Riders also couldn't attach screenshots and couldn't call support.
- Calling **15** (police) can be slow, and many women don't know where to report.
- In late 2025 the **Federal Ombudsperson (FOSPAH)** asked Yango and inDrive for proof of an inquiry committee, a code of conduct, complaint procedures, driver vetting, **route monitoring** and 3 years of complaint records. **We must be ready to show the same from day one.**
- Older surveys: about 30 % of women felt unsafe in ride-hailing and about 15 % faced harassment (Profit, 2019). Up to 90 % of women face some harassment while commuting (UN Women / Aurat Foundation).

### Women-only services
- **VSisters** (Pakistan, since June 2025, Lahore / Islamabad / Rawalpindi) is women-only with **cars and motorbikes**. It takes a 10 % commission and had 464 drivers and 3,500 rides at the time of the article. **It is a direct competitor.** Users are mostly students and working women, and **many choose bikes because they are cheaper.** The Digital Rights Foundation criticised it for weak data protection.
- **Driver supply is the hardest part** everywhere. Drivers worry about **night shifts**, family permission and isolated areas. Some services stop women drivers working late at night.
- Women-only services elsewhere were shut down for **discrimination** rules (Pinker, Portugal), so the **legal check** in PLAN.md matters.

## 2. Our answers (built into the prototype)

| Problem | What our app does |
|---|---|
| Driver asks for more money | **Fare lock:** after matching, the price is fixed and shown big on both phones ("Agreed fare – can't change"). The report screen has a one-tap "Asked for more money" option. The driver's reliability score drops. |
| Late cancellations | Both sides choose a **cancellation reason**. **Reliability %** shows on every driver card. A rider who keeps cancelling gets a gentle warning. |
| Fake "arrived" | Driver can tap **"I've arrived" only within ~150 m** of the pickup (location check). |
| Wrong arrival times | **Live ETA** that counts down as the driver moves. |
| Harassment through phone numbers | **Numbers are never shown.** In-app chat only, with quick replies. **Chat closes 30 minutes after the trip.** The driver sees only the rider's first name. |
| Contact after a complaint | Reporting someone **blocks them automatically** (never matched again, chat closed). They are **never told who reported them**, and their account is **paused at once** for serious reports. |
| Complaints ignored | Every report gets a **case number, status (Received → Reviewing → Resolved) and a promised reply time** (1 hour for serious reports). Shown in Safety → My reports. A **call-back request** button. |
| Route detours | **Route watch:** if the car goes far off the route or stops too long, the rider gets **"Are you OK?"**. No answer → the trusted contacts and the safety team are alerted. |
| Getting into the wrong car | **"Check your ride"** card: photo, car colour, plate, then the **PIN**. The trip can't start without the PIN. |
| Not knowing who to call | **SOS** screen: call 15 / 1122, alert the safety team, and send live location to trusted contacts in one place. |
| Families' worries | **Trusted contacts** (up to 5) and **auto-share every trip at night** (on by default). |
| Women drivers' own safety | Drivers see that **every rider is ID-verified** and her rating. They can set a **max pickup distance** and an **"online until" time**, and they have the same SOS, report and block tools. |
| Cost | **Bike** and **Car** rides. Bike fares are lower. |
| Support | Report with screenshots (later) and a **request a call back** option. Support staffed by women (your decision). |
| Ombudsperson readiness | The admin panel keeps a **case log** of every report with actions and timestamps, plus SOS alerts and suspensions. A code of conduct is accepted at driver sign-up. |

## 3. User flows covered

**Rider:** Welcome → phone → code → name → women-only verification (CNIC + live selfie) → home (greeting, where to, bike/car) → set fare → live offers (sort, raise, cancel with reason) → match → check your ride + PIN → live trip (ETA, chat, share, SOS, route watch) → pay cash → rate with tags / block / report → activity history → safety centre (trusted contacts, auto-share, my reports) → account (verification badge, language, delete account).

**Driver:** Welcome → phone → code → verification → driver application (vehicle, licence, registration, car photo, code of conduct) → waiting for approval → go online (hero switch, online-until time, pickup distance) → requests (accept / counter) → navigate → arrive (location-checked) → PIN → trip → collect cash → rate → earnings (today / week, reliability) → same safety centre.

**Safety team (admin):** live SOS alerts · report cases (pause / ban / resolve with a note) · driver document approvals · identity checks waiting for a result · user list.

## Sources
- inDrive reviews: [Trustpilot](https://ca.trustpilot.com/review/indrive.com), [Trustpilot p.7](https://www.trustpilot.com/review/indrive.com?page=7), [Sikayetvar: misleading wait times](https://www.sikayetvar.com/en/indrive-us/i-demand-indrive-app-fix-misleading-wait-times-and-unfair-rider-complaints), [Sikayetvar: fare negotiation](https://www.sikayetvar.com/en/indrive-us/i-pay-more-than-taximeter-rates-on-indrive-because-they-removed-fare-negotiation), [Unstar review analysis](https://unstar.app/blog/is-indrive-legit-safe-ride-hailing-app-reviews-2026)
- Pakistan safety: [Lok Sujag: women's safety in ride-hailing](https://loksujag.com/story/online-cab-service-women-safety), [Express Tribune: Yango, inDrive grilled over safety complaints](https://tribune.com.pk/story/2580125/yango-indrive-grilled-over-passenger-safety-complaints), [Profit: can women-only services solve harassment?](https://profit.pakistantoday.com.pk/2019/01/14/can-women-only-ride-hailing-services-solve-the-harassment-problem), [Arab News: VSisters](https://www.arabnews.pk/pakistan/behind-the-wheel-pakistans-first-women-only-ride-hailing-service-promises-safer-commutes-2614510), [Dawn](https://www.dawn.com/news/1857708), [Al Jazeera: motorcycles and harassment](https://www.aljazeera.com/economy/2019/12/3/easy-rider-motorcycles-help-pakistani-women-bypass-harassment)
- Women-only services elsewhere: [WageIndicator](https://wageindicator.org/labour-laws/platformeconomy/platform-economy-blogs/breaking-barriers-can-app-based-women-only-transport-services-succeed-between-safety-issues-social-norms-and-profit-models), [UCLA Anderson Review](https://www.anderson-review.ucla.edu/uber-gender), [YourStory](https://yourstory.com/herstory/2026/10/womens-safety-cannot-be-just-another-feature-on-the-app), [CS Monitor](https://csmonitor.com/World/Africa/2021/0527/By-women-for-women-African-ride-hailing-apps-attempt-to-put-safety-first)
