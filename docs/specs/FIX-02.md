# FIX-02 · Camera policy and the helpline form

## The package (backend `docs/plan/agentic_ai_brainstorm.md`, approved 17 December 2026)

> **FIX-02 · Camera policy and the helpline form** (S, risk: low; frontend repository)
> - Goal and tier: two screens do what they say (13.3, rows 2 and 3). Moves no tier.
> - Touches: `next.config.mjs` (one header value); `src/features/common/help/help-center.tsx`.
> - Needs: nothing. The builder first reproduces both faults.
> - Done when: the header allows the camera for the site's own pages and for nothing else; capture is checked
>   on one Android phone and one iPhone against a preview deploy, and the result is in the pull request;
>   choosing a photo from the gallery still works; the helpline never reports success when nothing was sent.
>   The simplest honest form is a contact line built from a support address in the host's settings, with the
>   form removed. A backend route that emails the team is a later choice.
> - Measure: a browser test reads the header; the phone check is recorded by hand.

Rows 2 and 3 of section 13.3: `next.config.mjs` sends `Permissions-Policy: camera=()`, which turns the camera off
for the site's own pages while `camera-capture.tsx` calls `getUserMedia`; and the helpline's submit handler waits
450 ms and reports success without making a request.

This branch starts from `features`. It does not need the `next`/`pdfjs-dist` upgrade (pull request #91).

## The faults, reproduced first

On `features` (470046f), dev server, Chrome with a fake camera that it grants without asking
(`--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`), so only the header can refuse it:

1. **Camera.** Every response carries `Permissions-Policy: camera=(), microphone=(), geolocation=()`. On
   `/workspace/upload?source=camera` the video never receives a frame (`videoWidth` stays 0) and the page says
   "The camera could not be opened. Allow camera access, or upload from the device.", although the browser would
   have allowed it. Screenshot: `docs/screenshots/fix-02/before-camera-blocked.png`.
2. **Helpline.** On `/help`, filling in the form with synthetic values and pressing "Request helpline support"
   shows "Helpline request received … Your submission has been recorded", and the page made **no request at all**
   after the tab was opened. Screenshot: `docs/screenshots/fix-02/before-helpline-false-success.png`.

The new browser test (below) failed all three of its tests on that code, for these reasons.

## What changed

| File | What |
|---|---|
| `next.config.mjs` | `camera=()` becomes `camera=(self)`; microphone and geolocation stay off |
| `src/features/common/help/help-center.tsx` | The helpline form is gone. The tab shows the support address, what to include, what never to send, and an "Email support" `mailto:` button |
| `tests/browser/camera-helpline.spec.ts`, `tests/browser/camera-helpline.config.ts` | The measure: header, camera, gallery and helpline (decision 5) |
| `docs/screenshots/fix-02/` | Before and after, 375 and 1440 px, light and dark |
| `docs/specs/FIX-02.md` | This file |

## Decisions

1. **`camera=(self)`.** The site's own pages may ask for the camera (the browser still asks the person); any other
   origin, including a page framed inside ours, may not. Microphone and geolocation stay `()`: nothing uses them.
2. **Where the address comes from.** `NEXT_PUBLIC_SUPPORT_EMAIL`, set in the host's settings (Vercel), read at build
   time. When it is not set, the panel shows the contact address the public site already shows
   (`CONTACT_EMAIL` in `src/features/public-site/content.ts`), so the line is never empty and no new address enters
   the code. Nothing was changed in Vercel: setting the variable is left to Jonathan; until then the panel shows
   the public site's address.
3. **No form, no success message.** Nothing in the panel sends anything, so nothing says that a request was
   received; the person's own mail program sends the message. The "Submit another request" state, the
   `onSubmitted` prop (no caller passed it) and the unused form imports are gone. The tab is "Helpline" instead of
   "Request helpline", and the intro says "email the AccordAI support team" instead of "request a helpline
   callback".
4. **The address is text, the button is the one link.** As a link inside the banner the address took the dark
   theme's link colour on the public `/help` page, which stays light, and was hard to read; the banner's styles
   also turn any `strong` inside it into a block. So the address sits in the guidance paragraph in bold, and
   "Email support" is the only `mailto:` link. No CSS file changed: the new markup uses existing classes and
   Tailwind's `grid gap-4` and the `text-sm` token.
5. **Two test files beyond the Touches list.** The measure asks for a browser test, so
   `tests/browser/camera-helpline.spec.ts` and its config were added, following FIX-01's pattern: its own dev
   server (port 3094, build folder `.next-fix02`), the backend faked inside the page from UI-01's fixtures,
   synthetic data only, and the fictional `help@accordai.example.test` as `NEXT_PUBLIC_SUPPORT_EMAIL`. Under the default config (`npm run test:browser`) the spec skips, because it needs the fake camera
   and the address only its own config provides.
6. **"Choosing a photo from the gallery still works"** is checked as the browser sees it: "Choose files" on the
   upload page opens the file chooser and a synthetic PNG lands in "Files in this upload". On a phone the same
   input opens the photo picker; the header does not govern it.

## How it was checked

Windows 11, Node 25.8.1 (CI: Node 22), installed Chrome.

- `npx playwright test -c tests/browser/camera-helpline.config.ts`: 3 passed. On `features` before the change:
  3 failed (header `camera=()`; no camera frame and the error message; no address and a form in the panel).
  1. The header on `/`, `/help` and `/workspace/upload` is exactly `camera=(self), microphone=(), geolocation=()`,
     and in the page `document.featurePolicy` allows the camera for the page's own origin, not for
     `https://other.example.test`, and not the microphone.
  2. On `/workspace/upload?source=camera` the fake camera delivers frames and no error shows; "Choose files" then
     takes a picture.
  3. The helpline tab shows `help@accordai.example.test`, the button's link is
     `mailto:help@accordai.example.test?subject=AccordAI%20helpline`, the panel has no form, input or submit button,
     nothing says "received" or "recorded", and no request other than a GET was made.
- `npm run lint`: 0 errors (21 warnings, as on `features`); `!important` 1771, at the ceiling.
- `npm run typecheck`: passes.
- `npm test`: 707 tests, 704 pass, 3 skipped, 0 fail.
- `npm run build`: passes; first-load JavaScript as on `features` (`/` 154 kB, `/login` 410 kB,
  `/workspace/documents/[id]` 410 kB, `/workspace/insights` 421 kB).
- `npm run metrics -- --build-log <log>`: every count at or under its ceiling.
- `npm run audit:check`: 16 found, 16 carried, no new or expired advisory (this branch does not carry #91).
- `npm run test:baseline`: 96 passed (4.4 min), no reference image or ceiling changed (no baseline screen shows the
  help panel).
- `npx playwright test tests/browser/camera-helpline.spec.ts` under the default config: 3 skipped (it needs its own
  config), so `npm run test:browser` gains no failing test.
- Screens: the helpline tab on the public `/help` page and in the workspace's "Help & support" dialog, at 375 and
  1440 px, light and dark: `docs/screenshots/fix-02/{public,app}-help-{light,dark}-{375,1440}.png`.

## Not tested

- **The phone check.** Capture on one Android phone and one iPhone against a preview deploy needs a person with
  the phones; it is recorded by hand in the pull request once done. The browser test uses Chrome's fake camera on
  Windows.
- Sending a message: `mailto:` hands over to the person's mail program, which a headless browser does not have.
- The production value of `NEXT_PUBLIC_SUPPORT_EMAIL`: not set by this package.
