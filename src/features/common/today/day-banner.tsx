"use client";

import { useEffect, useState, type ReactNode } from "react";
import { preload } from "react-dom";
import photo from "@/images/dashboard-day.webp";
import { greetingFor, sceneFor } from "@/lib/day-scene";
import { hourIn } from "@/lib/format";
import { cn } from "@/lib/utils";

/** The nearest ridge in the photo, traced, so the sun and moon pass behind the mountains. */
const RIDGE = "0,458 60,470 200,462 350,458 440,443 520,465 620,472 730,468 800,450 915,431 980,446 1055,432 1100,412 1150,420 "
  + "1200,418 1300,394 1400,416 1475,410 1545,376 1600,374 1672,340 1712,346 1762,336 1850,372 1884,364 1920,376 1966,359 "
  + "2040,386 2072,384 2146,370 2172,378 2172,600 0,600";
const STARS: Array<[number, number, number]> = [
  [120, 322, 2.4], [215, 368, 1.6], [330, 336, 2], [405, 392, 1.6], [520, 318, 3.2], [640, 372, 2], [760, 326, 1.6],
  [868, 398, 2.4], [990, 344, 2], [1085, 312, 1.6], [1275, 388, 2], [1340, 328, 3.2], [1455, 356, 1.6], [1530, 316, 2.4],
  [1618, 342, 2], [1735, 320, 1.6], [1880, 314, 2], [1962, 340, 3.2], [2050, 318, 1.6], [2120, 352, 2],
];
const SKIES = ["morning", "noon", "evening"] as const;

/** Asks for the photo while the figures are still loading, so it is there when the banner is drawn. */
export const preloadDayPhoto = () => preload(photo.src, { as: "image", fetchPriority: "high" });

/**
 * The top of the accountant's and local admin's Dashboard: a mountain view that follows the time of day, the
 * greeting, one line and the page's actions. It opens with one short sunrise and then stays still.
 */
export function DayBanner({ name, description, actions }: { name: string; description: string; actions: ReactNode }) {
  const hour = hourIn(new Date());
  const [rising, setRising] = useState(true);
  useEffect(() => {
    // Two frames, so the starting position is painted before the sun leaves it.
    let second = 0;
    const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => setRising(false)); });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
  }, []);
  const view = <image href={photo.src} x="0" y="200" width="2172" height="400" />;

  return (
    <div data-slot="day-banner" data-scene={sceneFor(hour)} className={cn("day-banner", rising && "is-rising")}>
      <svg viewBox="0 300 2172 214" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="day-morning" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" className="day-stop-morning-top" /><stop offset=".55" className="day-stop-morning-mid" /><stop offset="1" className="day-stop-morning-low" />
          </linearGradient>
          <linearGradient id="day-noon" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" className="day-stop-noon-top" /><stop offset=".7" className="day-stop-noon-mid" /><stop offset="1" className="day-stop-noon-low" />
          </linearGradient>
          <linearGradient id="day-evening" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" className="day-stop-evening-top" /><stop offset=".55" className="day-stop-evening-mid" /><stop offset="1" className="day-stop-evening-low" />
          </linearGradient>
          {/* Darkens the side the greeting sits on, so white text stays readable in every sky. */}
          <linearGradient id="day-shade" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" className="day-stop-shade-start" /><stop offset=".42" className="day-stop-shade-mid" /><stop offset=".62" className="day-stop-shade-end" />
          </linearGradient>
          <clipPath id="day-land"><polygon points={RIDGE} /></clipPath>
          <mask id="day-crescent">
            <rect width="2172" height="600" className="day-mask-keep" /><circle cx="1215" cy="338" r="24" className="day-mask-cut" />
          </mask>
        </defs>
        <g className="day-photo">{view}</g>
        {SKIES.map((sky) => <rect key={sky} className={`day-sky day-sky-${sky}`} x="0" y="200" width="2172" height="400" fill={`url(#day-${sky})`} />)}
        <rect x="0" y="200" width="2172" height="400" fill="url(#day-shade)" />
        <g className="day-stars">{STARS.map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} />)}</g>
        <circle className="day-sun" r="30" />
        <circle className="day-moon" cx="1196" cy="348" r="28" mask="url(#day-crescent)" />
        <g clipPath="url(#day-land)"><g className="day-photo">{view}</g></g>
      </svg>
      <div className="day-banner-row" data-slot="page-header">
        <div className="day-banner-text">
          <h1><span className="day-ink">{greetingFor(hour)}, {name}</span></h1>
          <p><span className="day-ink">{description}</span></p>
        </div>
        <div className="day-banner-actions">{actions}</div>
      </div>
    </div>
  );
}
