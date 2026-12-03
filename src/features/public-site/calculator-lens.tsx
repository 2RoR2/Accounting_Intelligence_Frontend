"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { MousePointer2 } from "lucide-react";
import calculator from "@/images/public-site/calculator-clean.png";

/**
 * Hero calculator with a circular lens that reveals the bill it is reading.
 * Pointer handling is ported from the previous AccordAiHero (pointer events for
 * mouse and touch, a coarse-pointer hint, and an idle "wander" on touch screens),
 * restyled to the approved design: a masked circle with a white ring.
 * Position is written to CSS variables, so moving the lens never re-renders React.
 */
type CalculatorLensProps = {
  /** "large" is the About hero size; "hero" is the landing page size. */
  size?: "hero" | "large";
  /** Show the "move your cursor" hint pill under the calculator. */
  showHint?: boolean;
};

export function CalculatorLens({ size = "hero", showHint = true }: CalculatorLensProps = {}) {
  const wrap = useRef<HTMLDivElement>(null);
  const figure = useRef<HTMLDivElement>(null);
  const [coarse, setCoarse] = useState(false);

  useEffect(() => {
    const root = wrap.current;
    const fig = figure.current;
    if (!root || !fig) return;
    const coarseQuery = window.matchMedia("(hover: none), (pointer: coarse)");
    const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncCoarse = () => setCoarse(coarseQuery.matches);
    syncCoarse();
    coarseQuery.addEventListener("change", syncCoarse);

    let lastInput = 0;
    let wander = 0;
    let frame = 0;
    let visible = true;

    const place = (x: number, y: number) => {
      fig.style.setProperty("--lx", `${Math.round(x)}px`);
      fig.style.setProperty("--ly", `${Math.round(y)}px`);
      root.dataset.lens = "on";
    };
    const fromPointer = (event: PointerEvent) => {
      const rect = fig.getBoundingClientRect();
      place(event.clientX - rect.left, event.clientY - rect.top);
      lastInput = performance.now();
    };
    const leave = (event: PointerEvent) => {
      // Touch keeps the lens open (it wanders); a mouse leaving closes it.
      if (event.pointerType === "mouse") root.dataset.lens = "off";
    };

    const tick = (now: number) => {
      frame = 0;
      if (!visible || !coarseQuery.matches || reduceQuery.matches) return;
      if (now - lastInput > 2500) {
        wander += 0.012;
        const rect = fig.getBoundingClientRect();
        place(rect.width * (0.5 + Math.sin(wander * 1.3) * 0.28), rect.height * (0.42 + Math.sin(wander * 0.9 + 1) * 0.22));
      }
      frame = window.requestAnimationFrame(tick);
    };
    const start = () => { if (!frame) frame = window.requestAnimationFrame(tick); };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      if (visible) start();
    });
    observer.observe(fig);
    const restart = () => start();
    coarseQuery.addEventListener("change", restart);
    reduceQuery.addEventListener("change", restart);

    fig.addEventListener("pointermove", fromPointer);
    fig.addEventListener("pointerdown", fromPointer);
    fig.addEventListener("pointerleave", leave);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      observer.disconnect();
      coarseQuery.removeEventListener("change", syncCoarse);
      coarseQuery.removeEventListener("change", restart);
      reduceQuery.removeEventListener("change", restart);
      fig.removeEventListener("pointermove", fromPointer);
      fig.removeEventListener("pointerdown", fromPointer);
      fig.removeEventListener("pointerleave", leave);
    };
  }, []);

  return (
    <div ref={wrap} className={size === "large" ? "ps-calc-wrap ps-calc-wrap-large" : "ps-calc-wrap"} data-lens="off" data-coarse={coarse ? "true" : "false"}>
      <div ref={figure} className="ps-calc ps-float">
        <Image
          src={calculator}
          alt="The AccordAI calculator. Move the cursor over it to see the bill it is reading."
          priority
          sizes={size === "large" ? "(max-width: 760px) 82vw, 500px" : "(max-width: 760px) 80vw, 360px"}
        />
        <div className="ps-lens" aria-hidden="true">
          <div className="ps-bill">
            <div className="ps-bill-head">
              <div>
                <div className="ps-bill-supplier">Pauh Builders Supply</div>
                <div className="ps-bill-address">Lot 12, Jalan Pending, 93450 Kuching</div>
              </div>
              <div className="ps-bill-word">INVOICE</div>
            </div>
            <div className="ps-bill-meta">
              <span>Invoice no.</span><b>INV-2026-118</b>
              <span>Date</span><b>4 Nov 2026</b>
              <span>Bill to</span><b>Accord Studio Sdn Bhd</b>
            </div>
            <div className="ps-bill-lines ps-num">
              <span>Cement, 20 bags</span><span>300.00</span>
              <span>River sand, 1 load</span><span>120.00</span>
              <span>Delivery</span><span>42.00</span>
            </div>
            <div className="ps-bill-total ps-num"><b>Total</b><b>RM 462.00</b></div>
          </div>
        </div>
        <div className="ps-lens-ring" aria-hidden="true" />
      </div>
      {showHint && (
        <p className="ps-hint">
          <MousePointer2 size={16} aria-hidden="true" />
          {coarse ? "Drag across the calculator to reveal the bill" : "Move your cursor over the calculator to reveal the bill"}
        </p>
      )}
    </div>
  );
}
