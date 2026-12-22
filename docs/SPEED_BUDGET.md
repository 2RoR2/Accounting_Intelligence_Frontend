# Speed budget (FE-12)

What "fast" means here, what six screens measured, and which of those figures a test now holds.

## Budgets

| Kind | Figure | Budget |
|---|---|---|
| Page | largest contentful paint | within 2.5 s |
| Page | cumulative layout shift | 0.1 or less |
| Page | an interaction answered | within 200 ms |
| Action | a click acknowledged | within 0.1 s |
| Action | a result, a skeleton or a busy sign | within 1 s |
| Action | anything over 10 s | a progress sign is still on screen |

## The six screens

Chosen from UI-01's sixteen.

| Screen | Why | Interaction timed | Action timed |
|---|---|---|---|
| `public-landing` | first page a visitor loads; public, so measurable when deployed | next screenshot in the carousel | open sign-in from the header |
| `public-sign-in` | every user passes it; public | show the password | submit the form |
| `acc-dashboard` | the accountant's first screen each day | change the theme | open the documents to check |
| `acc-document-review` | the core work, and the heaviest screen (scan beside fields) | open the Checks tab | save a corrected field |
| `acc-reconciliation` | the other daily job, with the longest list | filter to Money In | open a bank line for review |
| `admin-approvals` | the company admin's main decision | tick Select all | approve one document |

The Super Admin screens are left out: few people use them.

## Settings

Fixed in `tests/browser/speed.spec.ts`.

| Setting | Value |
|---|---|
| Build | production (`npm run build`, `next start`) on `localhost` |
| Browser | installed Chrome, headless, 1440 x 1000, light theme |
| CPU | slowed 2 times (Chrome DevTools) |
| Network | 40 ms latency, 10 Mbit/s down, 5 Mbit/s up, for the app's files |
| Server | the UI-01 fake backend, every answer after 200 ms; synthetic data only |
| Runs | 5 cold loads per screen; the figure is their median. One further run holds the action's request for 11 s |
| Workers | 1 |

Measured on 22 December 2026: Windows 11, Intel i7-12700H, Chrome 159.0.8154.110, with other builders running on the
same laptop.

```powershell
npm run build
```

```powershell
npm run test:speed
```

## Figures: local production build

Four whole runs, each figure a median of five. The table gives the **lowest and highest of the four medians**.
Runs 1 to 3 used the build of `features` at `c59bf61`; run 4 used `9267222` (with FE-11). **Bold** is a miss in at
least one run.

| Screen | Largest paint (ms) | Layout shift | Interaction (ms) | Acknowledged (ms) | Result or busy sign (ms) | Progress at 10 s |
|---|---|---|---|---|---|---|
| `public-landing` | **3344 to 4956** | 0 | 80 to 152 | **276 to 609** | 276 to 609 | no server request |
| `public-sign-in` | 1448 to 2448 | 0 | 40 to 80 | **50 to 146** | 51 to 146 | yes, "Please wait…" |
| `acc-dashboard` | **4220 to 5068** | 0.005 to 0.008 | 64 to 96 | **375 to 547** | 376 to 547 | yes, loading skeleton |
| `acc-document-review` | **2008 to 3676** | 0.012 | **184 to 320** | **126 to 164** | 126 to 164 | yes, "Saving..." |
| `acc-reconciliation` | **1972 to 3036** | 0.009 to 0.014 | 80 to 128 | **64 to 106** | 64 to 106 | yes, "Opening review…" |
| `admin-approvals` | **1932 to 2528** | 0.014 | 48 to 64 | **86 to 108** | 530 to 580 | **no** |

### How much it varies

Between whole runs on the same machine, a median of largest paint moved by up to 1.8 times
(`acc-document-review`, 2008 to 3676 ms), a click acknowledgement by up to 2.2 times (`public-landing`), and layout
shift by 0.005 or less. Single visits spread further: the worst was a dashboard paint of 8632 ms. Most of this is
the laptop being busy. Treat a timing as good to about a factor of two.

## Gates

A figure is a gate when the worst of its four medians is at or under **75% of the budget**, so that a slower CI
machine does not fail it by chance. CI runs `npm run test:speed` after the build.

| Screen | Gated |
|---|---|
| `public-landing` | layout shift, result within 1 s |
| `public-sign-in` | layout shift, interaction, result within 1 s, progress |
| `acc-dashboard` | layout shift, interaction, result within 1 s, progress |
| `acc-document-review` | layout shift, result within 1 s, progress |
| `acc-reconciliation` | layout shift, interaction, result within 1 s, progress |
| `admin-approvals` | layout shift, interaction, result within 1 s |

Not gated anywhere: largest paint and the 0.1 s acknowledgement. `public-landing`'s interaction met 200 ms in every
run, but its highest median (152) was over the 75% line. `public-sign-in`'s paint met 2.5 s in every run with 2% to
spare.

Proof that a gate fails: with a temporary 300 ms stall on each click of `acc-reconciliation`, the test failed with
`acc-reconciliation: interaction over budget (200), runs 392 to 440`, received 400. The stall was then removed.

If a gate fails in CI, read the printed `SPEED` line first: it has each median with its lowest and highest visit.
Do not raise a budget; a gate that proves unreliable on the runner comes out of `GATES`, with the figure written here.

## Screens that miss, for separate fixes

Nothing on a screen was changed by this package.

1. `public-landing`, `acc-dashboard`: largest paint well over 2.5 s. The landing page holds an opening loader for
   1.45 s by design; on the dashboard the largest element is the header picture or its heading.
2. `acc-document-review`, `acc-reconciliation`, `admin-approvals`: largest paint over or near 2.5 s. All signed-in
   routes load about 468 kB of first-load JavaScript (UI-01).
3. `acc-document-review`: opening a tab can take over 200 ms.
4. Every screen: the first sign after a click can take over 0.1 s, `public-landing` and `acc-dashboard` by several
   times.
5. `admin-approvals`: with a slow server, Approve only greys the buttons. Nothing says it is working, at 1 s or at
   10 s. It meets the 1 s budget above only because the fake server answers in 200 ms.

## Figures: deployed site

`https://accounting-intelligence-frontend.vercel.app`, 22 December 2026, production deployment of `9267222`
(GitHub's deployment record). Public pages only, reading only: nothing was signed in to, submitted or created. Same
CPU slowdown and runs; the real network, so no network settings and no fake server. One whole run.

| Screen | Largest paint (ms) | Layout shift | Interaction (ms) | Open sign-in (ms) |
|---|---|---|---|---|
| `public-landing` | **4332** (4072 to 6836) | 0 | 160 (96 to 280) | **478** (429 to 550) |
| `public-sign-in` | 1960 (1924 to 2508) | 0 | 56 (48 to 64) | not done: it would submit the form |

These are never gates: they depend on the network and on whether the server was asleep.

**Not measured on the deployed site:** `acc-dashboard`, `acc-document-review`, `acc-reconciliation`,
`admin-approvals`, and every action that sends something. To measure them: a company of synthetic data on a deployed
or staging site, an accountant and a local admin account for it, approved by Jonathan, who does the signing in,
and a decision on whether a sleeping server's wake-up counts.

To repeat the public figures:

```powershell
$env:SPEED_BASE_URL = "https://accounting-intelligence-frontend.vercel.app"; npm run test:speed; Remove-Item Env:SPEED_BASE_URL
```

## What these figures do not say

- A test is not a person's device or connection.
- The fake server is always awake and answers in 200 ms. The free host's wake-up after a sleep is not in any figure.
- One interaction and one action per screen are timed.
- "Acknowledged" is the first change on the page the test names (a busy label, a greyed button, the new address).
  A button's pressed style alone does not count.
- "Progress" means a skeleton, a busy region or a "…ing…" label, not a percentage.
