"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChartLine,
  CircleCheck,
  CircleMinus,
  FileCheck,
  Link2,
  List,
  Lock,
  Percent,
  Play,
  ScanLine,
  SearchCheck,
  ShieldAlert,
  ShieldCheck,
  Timer,
  Upload,
  UserCheck,
  Wrench,
} from "lucide-react";
import mascotStates from "@/images/public-site/mascot-states.png";
import { CalculatorLens } from "./calculator-lens";
import { QRCodeSVG } from "qrcode.react";
import { AI_FEATURES, LIVE_SITE_URL, ROUTES, SCREENS, TOUR_VIDEO_POSTER, TOUR_VIDEO_URL, WORKSPACE_SLIDES } from "./content";
import { FullFooter, PublicSite } from "./site-chrome";

const SCREEN_SIZES = "(max-width: 760px) 100vw, 760px";

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function Hero() {
  return (
    <section aria-labelledby="hero-title" className="ps-hero ps-overlap-nav">
      <div className="ps-wrap ps-hero-grid">
        <div className="ps-hero-copy">
          <span className="ps-chip ps-rise"><span className="ps-live-dot ps-ping" aria-hidden="true" /> Live on UAT · built with SAIC</span>
          <h1 id="hero-title" className="ps-hero-title ps-rise2">
            Accountants check.<br /><span className="ps-blue">AccordAI does the typing.</span>
          </h1>
          <p className="ps-lead ps-rise3">
            AI reads every supplier invoice, bill and receipt, checks each value against the page, and flags fraud before you pay. A person approves everything that posts.
          </p>
          <div className="ps-actions ps-rise3">
            <a className="ps-btn ps-btn-primary" href="#video"><Play size={16} fill="currentColor" aria-hidden="true" /> Watch the 90-second tour</a>
            <Link className="ps-btn ps-btn-ghost" href={ROUTES.register}>Register company</Link>
          </div>
          <ul className="ps-hero-checks ps-rise3">
            <li><Check size={16} strokeWidth={2.5} aria-hidden="true" /> Checked against the page</li>
            <li><Check size={16} strokeWidth={2.5} aria-hidden="true" /> Fraud caught before payment</li>
            <li><Check size={16} strokeWidth={2.5} aria-hidden="true" /> A person approves</li>
          </ul>
        </div>
        <div className="ps-hero-visual">
          <div className="ps-hero-ring ps-ring" aria-hidden="true" />
          <div className="ps-hero-glow" aria-hidden="true" />
          <CalculatorLens />
          <div className="ps-float-chip ps-float-chip-total ps-float2">
            <span className="ps-chip-ic ps-chip-ic-ok"><Check size={16} strokeWidth={2.5} aria-hidden="true" /></span>
            <span><b>Total RM 462.00</b><br /><span className="ps-muted">found on the page</span></span>
          </div>
          <div className="ps-float-chip ps-float-chip-bank ps-float">
            <span className="ps-chip-ic ps-chip-ic-risk"><ShieldAlert size={16} aria-hidden="true" /></span>
            <span><b>Bank account changed</b><br /><span className="ps-muted">…2093 → …4417</span></span>
          </div>
          <div className="ps-float-tag ps-float2">Read in ~8 s</div>
        </div>
      </div>
    </section>
  );
}

const PROOF = [
  { icon: CircleCheck, value: "97.1%", label: "of fields right when the AI answered" },
  { icon: Timer, value: "~8 s", label: "to read a document" },
  { icon: Wrench, value: "6.7%", label: "of documents needed a fix" },
  { icon: ShieldCheck, value: "0", label: "values kept without page evidence" },
];

function ProofBand() {
  return (
    <section aria-label="Measured results" className="ps-wrap ps-proof">
      <div className="ps-band">
        {PROOF.map(({ icon: Icon, value, label }) => (
          <div key={label} className="ps-band-item">
            <span className="ps-stat-ic"><Icon size={22} aria-hidden="true" /></span>
            <div>
              <div className="ps-band-value ps-num">{value}</div>
              <div className="ps-band-label">{label}</div>
            </div>
          </div>
        ))}
      </div>
      <p className="ps-footnote">
        Measured on our held-out test set of 60 documents. Counting the 4 the free AI tier could not answer, field accuracy is 91.3%; those went to review instead of being filled in.
      </p>
    </section>
  );
}

function TourVideo() {
  const [playing, setPlaying] = useState(false);
  const [pending, setPending] = useState(false);
  const play = () => (TOUR_VIDEO_URL ? setPlaying(true) : setPending(true));
  return (
    <section id="video" aria-labelledby="video-title" className="ps-wrap ps-section ps-video-section">
      <div className="ps-section-head">
        <span className="ps-eyebrow">See it work</span>
        <h2 id="video-title" className="ps-h2">AccordAI in 90 seconds</h2>
        <p className="ps-lead">From a paper bill to a checked, approved record, with the fraud check and month-end along the way.</p>
      </div>
      <div className="ps-video">
        {playing ? (
          <video src={TOUR_VIDEO_URL} poster={TOUR_VIDEO_POSTER} controls autoPlay playsInline preload="metadata" />
        ) : (
          <>
            <Image src={TOUR_VIDEO_POSTER} alt="" aria-hidden="true" fill sizes="(max-width: 1200px) 100vw, 1152px" className="ps-video-poster" />
            <button type="button" className="ps-video-play" aria-label="Play the video" onClick={play}>
              <Play size={36} fill="currentColor" aria-hidden="true" />
            </button>
            <p className="ps-video-note" role="status">{pending ? "Video coming soon." : ""}</p>
          </>
        )}
      </div>
    </section>
  );
}

const STEPS = [
  { icon: Upload, title: "Capture", text: "Upload a PDF, scan or phone photo. The same file twice is refused." },
  { icon: ScanLine, title: "Read", text: "OCR finds every line; the AI proposes each field. Images never leave our server." },
  { icon: SearchCheck, title: "Verify", text: "Every value must be printed on the page. If not, it is thrown away." },
  { icon: UserCheck, title: "Approve", text: "The accountant checks; a different person approves." },
  { icon: ChartLine, title: "Post and close", text: "Journals post, bank lines match, reports and month-end update." },
];

function HowItWorks() {
  return (
    <section aria-labelledby="flow-title" className="ps-wrap ps-section">
      <div className="ps-section-head">
        <span className="ps-eyebrow">How it works</span>
        <h2 id="flow-title" className="ps-h2">From paper to trusted record.</h2>
        <p className="ps-lead">Five steps, with a person in control at the one that matters.</p>
      </div>
      <div className="ps-timeline">
        <div className="ps-timeline-line" aria-hidden="true" />
        <ol className="ps-steps">
          {STEPS.map(({ icon: Icon, title, text }, index) => (
            <li key={title} className="ps-step">
              <span className="ps-step-ic"><Icon size={22} aria-hidden="true" /></span>
              <span className="ps-step-num ps-num">STEP {index + 1}</span>
              <span className="ps-step-title">{title}</span>
              <span className="ps-step-text">{text}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function WorkspaceCarousel() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [interacted, setInteracted] = useState(false);
  const count = WORKSPACE_SLIDES.length;
  const go = (next: number) => { setIndex(((next % count) + count) % count); setInteracted(true); };

  useEffect(() => {
    if (paused || prefersReducedMotion()) return;
    const timer = window.setTimeout(() => setIndex((current) => (current + 1) % count), 4000);
    return () => window.clearTimeout(timer);
  }, [index, paused, count]);

  const slide = WORKSPACE_SLIDES[index];
  const prev = WORKSPACE_SLIDES[(index - 1 + count) % count];
  const next = WORKSPACE_SLIDES[(index + 1) % count];
  return (
    <section aria-labelledby="look-title" className="ps-dark ps-look">
      <div className="ps-wrap">
        <div className="ps-section-head">
          <span className="ps-eyebrow ps-eyebrow-dark">Modules</span>
          <h2 id="look-title" className="ps-h2 ps-look-title">A general look across<br className="ps-br-wide" /> the workspace.</h2>
          <p className="ps-lead">Real AccordAI screens. The open card stays in the centre and moves every 4 seconds.</p>
        </div>
        <div
          className="ps-carousel"
          role="group"
          aria-roledescription="carousel"
          aria-label="AccordAI screens"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false); }}
        >
          <div className="ps-carousel-stage">
            <Image className="ps-carousel-side ps-carousel-side-prev" src={prev.img} alt="" aria-hidden="true" sizes={SCREEN_SIZES} />
            <figure className="ps-window ps-carousel-main" aria-roledescription="slide" aria-label={`${index + 1} of ${count}: ${slide.title}`}>
              <div className="ps-window-bar">
                <span className="ps-lights" aria-hidden="true"><i /><i /><i /></span>
                <span className="ps-window-title">AccordAI · {slide.title}</span>
                <span className="ps-window-live">LIVE</span>
              </div>
              <div className="ps-screen-stack ps-carousel-screen">
                {WORKSPACE_SLIDES.map((item, k) => (
                  <Image key={item.title} src={item.img} alt={k === index ? item.alt : ""} aria-hidden={k === index ? undefined : true} sizes={SCREEN_SIZES} data-on={k === index ? "true" : "false"} />
                ))}
              </div>
              <figcaption aria-live={interacted ? "polite" : "off"}><b>{slide.title}.</b> {slide.caption}</figcaption>
            </figure>
            <Image className="ps-carousel-side ps-carousel-side-next" src={next.img} alt="" aria-hidden="true" sizes={SCREEN_SIZES} />
          </div>
          <div className="ps-carousel-controls">
            <button type="button" className="ps-round ps-round-light" aria-label="Previous screen" onClick={() => go(index - 1)}><ArrowLeft size={20} aria-hidden="true" /></button>
            <div className="ps-dots">
              {WORKSPACE_SLIDES.map((item, k) => (
                <button key={item.title} type="button" className="ps-dot" data-on={k === index ? "true" : "false"} aria-label={`Show ${item.title}`} aria-current={k === index ? "true" : undefined} onClick={() => go(k)} />
              ))}
            </div>
            <button type="button" className="ps-round ps-round-blue" aria-label="Next screen" onClick={() => go(index + 1)}><ArrowRight size={20} aria-hidden="true" /></button>
          </div>
        </div>
      </div>
    </section>
  );
}

function AiExplorer() {
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const count = AI_FEATURES.length;
  const select = (next: number, focus = false) => {
    const k = ((next % count) + count) % count;
    setActive(k);
    if (focus) tabs.current[k]?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, number> = { ArrowDown: active + 1, ArrowRight: active + 1, ArrowUp: active - 1, ArrowLeft: active - 1, Home: 0, End: count - 1 };
    if (!(event.key in keys)) return;
    event.preventDefault();
    select(keys[event.key], true);
  };
  const feature = AI_FEATURES[active];
  return (
    <section aria-labelledby="ai-title" className="ps-wrap ps-section">
      <div className="ps-section-head ps-section-head-row">
        <div className="ps-section-head">
          <span className="ps-eyebrow">AI that does the work up to the decision</span>
          <h2 id="ai-title" className="ps-h2">Six things AccordAI does before you have to.</h2>
        </div>
        <Link className="ps-btn ps-btn-ghost" href={ROUTES.features}>See all features <ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
      <div className="ps-explorer">
        <div>
          {/* Hovering or focusing the list pauses the 5 s progress bar, which drives auto-advance. */}
          <div role="tablist" aria-label="AI features" aria-orientation="vertical" className="ps-feat-list" onKeyDown={onKeyDown}>
            {AI_FEATURES.map((item, k) => {
              const on = k === active;
              return (
                <button
                  key={item.title}
                  ref={(node) => { tabs.current[k] = node; }}
                  type="button"
                  role="tab"
                  id={`ps-feat-tab-${k}`}
                  aria-selected={on}
                  aria-controls="ps-feat-panel"
                  tabIndex={on ? 0 : -1}
                  className="ps-feat-tab"
                  data-on={on ? "true" : "false"}
                  onClick={() => select(k)}
                >
                  <span className="ps-feat-title"><span className="ps-feat-dot" aria-hidden="true" />{item.title}</span>
                  <span className="ps-feat-text">{item.text}</span>
                  {on && <span key={active} className="ps-feat-bar" aria-hidden="true" onAnimationEnd={() => select(active + 1)} />}
                </button>
              );
            })}
          </div>
          <Link href={ROUTES.features} className="ps-text-link ps-feat-more">See every feature in detail <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
        <figure id="ps-feat-panel" role="tabpanel" aria-labelledby={`ps-feat-tab-${active}`} className="ps-window ps-explorer-panel">
          <div className="ps-window-bar">
            <span className="ps-lights" aria-hidden="true"><i /><i /><i /></span>
            <span className="ps-window-title">AccordAI · {feature.title}</span>
          </div>
          <div className="ps-screen-stack ps-explorer-screen">
            {AI_FEATURES.map((item, k) => (
              <Image key={item.title} src={item.img} alt={k === active ? item.alt : ""} aria-hidden={k === active ? undefined : true} sizes={SCREEN_SIZES} data-on={k === active ? "true" : "false"} />
            ))}
          </div>
        </figure>
      </div>
    </section>
  );
}

const TRUST = [
  { icon: FileCheck, title: "Checked against the page", text: "A value not printed on the document is discarded." },
  { icon: Link2, title: "No invented figures", text: "Ask answers use numbers from your books, each with a source link." },
  { icon: CircleMinus, title: "Nothing happens on its own", text: "It never posts, pays or sends. A person confirms each step." },
  { icon: Percent, title: "Tax as printed", text: "Tax is read from the document, never calculated or filed." },
  { icon: Lock, title: "Private by design", text: "Personal numbers masked before any AI; images stay on our server." },
  { icon: List, title: "Every decision logged", text: "Approvals, overrides and AI questions sit in the audit trail." },
];

function Trust() {
  return (
    <section aria-labelledby="trust-title" className="ps-wrap ps-section">
      <div className="ps-trust">
        <div className="ps-trust-copy">
          <span className="ps-eyebrow ps-eyebrow-dark">Trust</span>
          <h2 id="trust-title" className="ps-h2 ps-on-dark">AI suggests.<br />People decide.</h2>
          <p className="ps-lead ps-lead-dark">AccordAI takes away the typing, chasing and checking. Judgement, scepticism and sign-off stay with the accountant.</p>
          <Image src={mascotStates} alt="The AccordAI puppy mascot in its nine states" className="ps-trust-mascot" sizes="(max-width: 760px) 90vw, 460px" />
        </div>
        <ul className="ps-trust-list">
          {TRUST.map(({ icon: Icon, title, text }) => (
            <li key={title}>
              <span className="ps-tick"><Icon size={16} aria-hidden="true" /></span>
              <span><b>{title}</b><span>{text}</span></span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const COMPARE: [string, string, string][] = [
  ["Reads receipts and bills", "Yes", "Yes"],
  ["Checks each value against the page", "Rarely", "Always"],
  ["Fraud check before payment", "No", "Yes"],
  ["Reports that explain themselves", "No", "Yes"],
  ["Month-end close", "Checklist", "Guided, with evidence"],
];

function ReportsAndCompare() {
  return (
    <section aria-labelledby="reports-title" className="ps-wrap ps-section ps-two-cards">
      <div className="ps-card ps-stack">
        <span className="ps-eyebrow">Reports</span>
        <h2 id="reports-title" className="ps-h3">25+ reports that explain themselves</h2>
        <p className="ps-body">Profit and loss, balance sheet, ageing, cash flow, sales by customer and more. Export to Excel or a signed-off PDF, then press <b>Explain this report</b>.</p>
        <Image className="ps-shot ps-shot-report" src={SCREENS.report} alt="Comparative profit and loss report with Explain this report" sizes="(max-width: 760px) 100vw, 560px" />
      </div>
      <div className="ps-card ps-stack">
        <span className="ps-eyebrow">Why AccordAI</span>
        <h2 className="ps-h3">More than automation</h2>
        <div className="ps-table-scroll">
          <table className="ps-compare">
            <thead>
              <tr><th scope="col">Capability</th><th scope="col">Typical cloud accounting</th><th scope="col" className="ps-compare-us">AccordAI</th></tr>
            </thead>
            <tbody>
              {COMPARE.map(([capability, typical, ours]) => (
                <tr key={capability}>
                  <th scope="row">{capability}</th>
                  <td className={typical === "Yes" ? undefined : "ps-compare-weak"}>{typical}</td>
                  <td className="ps-compare-us">{ours}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Link href={ROUTES.faq} className="ps-text-link">Questions? Read the FAQ <ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
    </section>
  );
}

function Cta() {
  return (
    <section id="cta" aria-labelledby="cta-title" className="ps-wrap ps-section ps-section-last">
      <div className="ps-cta">
        <div className="ps-stack">
          <h2 id="cta-title" className="ps-h2 ps-on-dark">Let your accountants check, not type.</h2>
          <p className="ps-cta-text">Register your company, invite your accountant and upload your first bill. It is read in seconds.</p>
          <div className="ps-actions">
            <Link className="ps-btn ps-btn-white" href={ROUTES.register}>Register company</Link>
            <Link className="ps-btn ps-btn-dark" href={ROUTES.login}>Log in</Link>
          </div>
        </div>
        <div className="ps-cta-qr">
          <div role="img" aria-label={`QR code that opens ${LIVE_SITE_URL}`} className="ps-qr">
            <QRCodeSVG value={LIVE_SITE_URL} size={116} level="M" fgColor="#071530" bgColor="#ffffff" marginSize={0} />
          </div>
          <p>Scan to open AccordAI on your phone.<br /><span className="ps-qr-url">{LIVE_SITE_URL.replace(/^https:\/\//, "").replace(/\/$/, "")}</span></p>
        </div>
      </div>
    </section>
  );
}

function Announcement() {
  return (
    <div className="ps-announce">
      <b>Final demo · Wed 2 Dec 2026</b> · Swinburne Sarawak × SAIC · <a href="#video">Watch the 90-second tour</a>
    </div>
  );
}

export function Landing() {
  // The opening loader mounts this page after navigation, so a /#video style link needs a nudge.
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) return;
    const target = document.getElementById(id);
    target?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
  }, []);
  return (
    <PublicSite page="home" announcement={<Announcement />} footer={<FullFooter onPage />}>
      <Hero />
      <ProofBand />
      <TourVideo />
      <HowItWorks />
      <WorkspaceCarousel />
      <AiExplorer />
      <Trust />
      <ReportsAndCompare />
      <Cta />
    </PublicSite>
  );
}
