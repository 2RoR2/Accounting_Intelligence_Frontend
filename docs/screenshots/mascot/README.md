# AccordAI puppy mascot: screenshots and checks

Taken on 29 Nov 2026 from a dev server with `NEXT_PUBLIC_ASSISTANT_MOCK=1` (built-in synthetic answers). The signed-in
user (`/api/auth/me`) and an empty AI Inbox (`/api/inbox`) were stubbed in the browser. No real company data was used.

| File | What it shows |
| --- | --- |
| `gallery-light.png`, `gallery-dark.png` | All nine states, still pose (`/dev/mascot?still=1`) |
| `state-<name>.png` | Each state on its own, transparent background |
| `sizes-dark.png` | 22, 28, 38 and 64 px |
| `launcher-{desktop,mobile}-{light,dark}.png` | "Ask AccordAI" button with the puppy (icon-only button at phone width) |
| `launcher-thinking-*.png`, `launcher-celebrate-light.png` | Launcher while a question is out; after `celebrate()` |
| `panel-{hello,thinking,answered}-{light,dark}.png` | Panel header avatar: opened, busy, answer arrived |
| `panel-sorry-light.png`, `panel-celebrate-light.png` | A refused question ("Pay supplier ABC now"); `celebrate()` |
| `panel-mobile-{light,dark}.png` | Full-screen sheet on a 390 px phone |
| `inbox-caught-up-{desktop,mobile}-{light,dark}.png` | AI Inbox empty state: "All caught up" |
| `panel-empty-{desktop,mobile}-{light,dark}.png` | Empty Ask panel: puppy hero (hello, then idle) instead of the sparkle tile |
| `conversation-{desktop,mobile}-{light,dark}.png`, `conversation-top-desktop-light.png` | Reply avatars: "Hi" (hello), a bills answer (happy), "Tell me a joke" ("not yet", sorry) |
| `explain-button-{light,dark}.png` | "Explain this report" with a still puppy chip (buttons disabled: no report data in the stub) |

Taken on 30 Nov 2026 (follow-up): reply avatars are still poses except the newest reply, which moves while being
worked on and for 3.5 s after it arrives.

No video: Playwright's video capture needs its own ffmpeg download, which is not installed here. Open `/dev/mascot`
in `npm run dev` to see the motion. It shows every state plus `celebrate()` and `signalMascot("sorry")` buttons.

## Size

| | Raw | Gzip |
| --- | --- | --- |
| SVG markup for one state (rendered) | 3.2 to 4.1 KB | 1.0 to 1.2 KB |
| `src/styles/mascot.css` | 9.8 KB | 3.0 KB |
| `src/components/mascot/*.ts(x)` source (before minifying) | 26 KB | 8.6 KB |

No images, fonts, filters, Lottie, video, WebGL or new dependencies.

## Performance (Chrome 10 s runs, headless, `next dev`, 1440x900)

Body motion (bob, hop, breathe, shake) is a transform on the HTML wrapper `span.mascot`, which Chrome composites. Chrome
does not composite animations of parts inside an SVG. So long-lived poses (idle, sleeping, alert, offline) blink, wag or
float their z's only during a 1.8 s "tick" every 5 to 6 s. Short reactions (hello, thinking, answered, sorry,
celebrate) animate their parts only for their few seconds.

Main-thread time over 10 s (Chrome `Performance.getMetrics`), AI Inbox empty with the Ask panel open (3 puppies:
launcher, panel header, inbox), after the hello wave ended:

| Variant | Task | Style | Layout |
| --- | --- | --- | --- |
| Puppies animated | 284 ms (2.8%) | 48 ms | 11 ms |
| Body motion only | 174 ms | 42 ms | 0 ms |
| Puppies still | 58 ms | 8 ms | 0 ms |
| No puppies | 68 ms | 8 ms | 0 ms |

Long tasks (PerformanceObserver `longtask`, 10 s with a frame-counting rAF probe): **0** in every run, including the
14-puppy gallery with all nine states animating at once. Frame pacing ran at 124 to 144 fps (headless, no vsync cap).
Each animated run had one isolated frame gap (166 ms in the app, 354 ms in the gallery) with no long task behind it. A
separate 20 s run showed gaps of several seconds, also with no long task and mostly outside a tick. That points to the
headless browser being descheduled on a busy machine, not to page work. Worth repeating in a visible Chrome window
(DevTools > Performance, 10 s with the panel open) before the demo.

`prefers-reduced-motion: reduce` (and the `still` prop) stops all motion. While the tab is hidden, `html.mascot-paused`
pauses every animation and the tick timer skips.
