"use client";

import Image from "next/image";
import Link from "next/link";
import { useId, useRef, useState } from "react";
import { CircleHelp, Lock, Percent, Search, SearchCheck, Shield, type LucideIcon } from "lucide-react";
import puppyHello from "@/images/public-site/puppy-hello.png";
import { CONTACT_EMAIL, FAQ_CATEGORIES, FAQ_ITEMS, ROUTES, type FaqCategory } from "./content";
import { PublicSite, SlimFooter } from "./site-chrome";

const TOPICS: { cat: FaqCategory; icon: LucideIcon; title: string; text: string }[] = [
  { cat: "AI and accuracy", icon: SearchCheck, title: "AI and accuracy", text: "How values are checked" },
  { cat: "Fraud and controls", icon: Shield, title: "Fraud and controls", text: "Fraud Shield, approvals" },
  { cat: "Security and privacy", icon: Lock, title: "Security and privacy", text: "Masking, sign-in, audit" },
  { cat: "Tax and compliance", icon: Percent, title: "Tax and compliance", text: "Read as printed, never filed" },
];

export function FaqPage() {
  const [cat, setCat] = useState<FaqCategory>("All");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(0);
  const results = useRef<HTMLDivElement>(null);
  const baseId = useId();

  const q = query.trim().toLowerCase();
  const shown = FAQ_ITEMS.map((item, k) => ({ ...item, k }))
    .filter((item) => cat === "All" || item.cat === cat)
    .filter((item) => !q || `${item.q} ${item.a} ${item.cat}`.toLowerCase().includes(q));

  const pickTopic = (next: FaqCategory) => {
    setCat(next);
    setQuery("");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    results.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };

  return (
    <PublicSite
      page="faq"
      footer={<SlimFooter links={[{ href: ROUTES.home, label: "Home" }, { href: ROUTES.features, label: "Features" }]} />}
    >
      <header className="ps-faq-head-wrap">
        <div className="ps-faq-head">
          <div className="ps-pup" aria-hidden="true">
            <div className="ps-pup-glow" />
            <Image className="ps-pup-img" src={puppyHello} alt="" width={260} height={260} priority />
            <div className="ps-pup-bubble">What’s up?<span>Ask me anything</span></div>
          </div>
          <div className="ps-faq-intro">
            <span className="ps-eyebrow ps-eyebrow-dark ps-eyebrow-icon"><CircleHelp size={16} aria-hidden="true" /> Help centre</span>
            <h1 className="ps-page-title ps-on-dark">How can we <span className="ps-sky">help?</span></h1>
            <p className="ps-lead ps-lead-dark">How AccordAI reads documents, keeps your data safe and leaves every decision with you.</p>
            <label htmlFor="faq-search" className="ps-sr-only">Search the FAQ</label>
            <div className="ps-search">
              <Search size={20} aria-hidden="true" />
              <input
                id="faq-search"
                type="search"
                placeholder="Search, e.g. tax, privacy, wrong value"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-controls={`${baseId}-list`}
              />
            </div>
          </div>
          <div className="ps-topics">
            {TOPICS.map(({ cat: topic, icon: Icon, title, text }) => (
              <button key={topic} type="button" className="ps-topic" onClick={() => pickTopic(topic)}>
                <span className="ps-topic-ic"><Icon size={18} aria-hidden="true" /></span>
                <span><b>{title}</b><span>{text}</span></span>
              </button>
            ))}
          </div>
        </div>
      </header>

      <div ref={results} className="ps-faq-wrap ps-faq-cats" role="group" aria-label="Filter by category">
        {FAQ_CATEGORIES.map((label) => (
          <button key={label} type="button" className="ps-cat" aria-pressed={label === cat} onClick={() => setCat(label)}>
            {label}
          </button>
        ))}
      </div>

      <div className="ps-faq-wrap ps-faq-body">
        <p className="ps-sr-only" aria-live="polite">{shown.length === 1 ? "1 question shown" : `${shown.length} questions shown`}</p>
        {shown.length === 0 && (
          <p className="ps-faq-empty">No question matches “{query}”. Try another word, or ask AccordAI inside the app.</p>
        )}
        <div id={`${baseId}-list`} className="ps-faq-list">
          {shown.map((item) => {
            const isOpen = open === item.k;
            const buttonId = `${baseId}-q-${item.k}`;
            const panelId = `${baseId}-a-${item.k}`;
            return (
              <div key={item.k} className="ps-faq-item">
                <h2 className="ps-faq-q-heading">
                  <button
                    id={buttonId}
                    type="button"
                    className="ps-faq-q"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => setOpen(isOpen ? -1 : item.k)}
                  >
                    <span><span className="ps-faq-cat">{item.cat}</span>{item.q}</span>
                    <span className="ps-faq-sign" aria-hidden="true">{isOpen ? "−" : "+"}</span>
                  </button>
                </h2>
                <div id={panelId} role="region" aria-labelledby={buttonId} hidden={!isOpen} className="ps-faq-a">
                  <p>{item.a}</p>
                </div>
              </div>
            );
          })}
        </div>
        <div className="ps-faq-more">
          <div>
            <div className="ps-faq-more-title">Still have a question?</div>
            <div className="ps-faq-more-text">Ask AccordAI inside the app, or email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</div>
          </div>
          <div className="ps-actions">
            <Link className="ps-btn ps-btn-outline" href={ROUTES.help}>Tutorial and helpline</Link>
            <Link className="ps-btn ps-btn-primary" href={ROUTES.home}>Back to home</Link>
          </div>
        </div>
      </div>
    </PublicSite>
  );
}
