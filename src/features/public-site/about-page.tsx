import Image from "next/image";
import Link from "next/link";
import { Camera, Cpu, Database, ScanLine, ShieldCheck } from "lucide-react";
import saicLogo from "@/images/public-site/saic-logo.webp";
import saicVisit from "@/images/public-site/saic-visit-25nov.jpg";
import swinburneLogo from "@/images/public-site/swinburne-sarawak-logo.svg";
import { CalculatorLens } from "./calculator-lens";
import { CONTACT_EMAIL, ROUTES, TEAM } from "./content";
import { PublicSite, SlimFooter } from "./site-chrome";

const JOURNEY = [
  // TODO(team): replace [MONTH 2026] with the kick-off month.
  { when: "[MONTH 2026]", title: "Project kick-off", text: "Requirements with SAIC: what accountants type, check and chase every month." },
  { when: "Sprints 1–2", title: "Read and check", text: "OCR, AI extraction checked against the page, review and approval, posting." },
  { when: "25 Nov 2026", title: "Presented to SAIC", text: "A live demo on our own documents; SAIC asked for more AI. We listened." },
  { when: "Sprint 3", title: "AI that helps decide", text: "Fraud Shield, AI Inbox, month-end close, collections, 25+ reports and Ask AccordAI." },
  { when: "2 Dec 2026", title: "Final demo", text: "AccordAI v1.0, live for SAIC's accountants to try.", now: true },
];

const BUILT = [
  { icon: ScanLine, title: "Reading", text: "PDF text layer or on-server OCR (PaddleOCR models via RapidOCR). Images stay on our server." },
  { icon: Cpu, title: "AI", text: "Open-weight gpt-oss models for reading and answering, with every value checked against the page." },
  { icon: Database, title: "Platform", text: "FastAPI and PostgreSQL behind, Next.js in front. Each company sees only its own books." },
  { icon: ShieldCheck, title: "Security", text: "Masking before any AI, MFA for admins, audit trail, prompt-injection and upload guards." },
];

function Marquee({ text, copies, className }: { text: string; copies: number; className: string }) {
  return (
    <div className="ps-mq-row" aria-hidden="true">
      <div className={`ps-mq ${className}`}>
        {Array.from({ length: copies }, (_, k) => <span key={k}>{text}</span>)}
      </div>
    </div>
  );
}

export function AboutPage() {
  return (
    <PublicSite
      page="about"
      footer={<SlimFooter links={[{ href: ROUTES.home, label: "Home" }, { href: ROUTES.features, label: "Features" }, { href: ROUTES.faq, label: "FAQ" }]} />}
    >
      <section aria-labelledby="about-title" className="ps-about-hero ps-overlap-nav">
        <div className="ps-about-stage">
          <Marquee text="ACCORD AI" copies={6} className="ps-mq-left ps-mq-ghost" />
          <Marquee text="ACCOUNTING INTELLIGENCE" copies={4} className="ps-mq-right ps-mq-solid" />
          <div className="ps-about-calc">
            <CalculatorLens size="large" showHint={false} />
          </div>
          <div className="ps-about-scroll"><span className="ps-live-dot ps-live-dot-blue ps-ping" aria-hidden="true" /> Scroll to meet the team</div>
          <div className="ps-about-tag">AccordAI · Accounting Intelligence · Swinburne Sarawak × SAIC</div>
        </div>
        <div className="ps-wrap ps-about-intro ps-rise">
          <span className="ps-eyebrow">About us</span>
          <h1 id="about-title" className="ps-page-title">Built with accountants,<br /><span className="ps-blue">for accountants.</span></h1>
          <p className="ps-lead">AccordAI is a Swinburne University of Technology Sarawak final-year project, built with the accountants at SAIC to take the typing, chasing and checking off their day.</p>
          <div className="ps-actions ps-actions-center">
            <a className="ps-btn ps-btn-primary" href="#team">Meet the team</a>
            <a className="ps-btn ps-btn-ghost" href="#saic">Our partner, SAIC</a>
          </div>
        </div>
      </section>

      <section aria-labelledby="story-title" className="ps-wrap ps-section ps-split">
        <div className="ps-stack">
          <span className="ps-eyebrow">Our story</span>
          <h2 id="story-title" className="ps-h2 ps-h2-sm">It started with a stack of invoices.</h2>
          <p className="ps-lead">Accountants at small firms type every supplier bill by hand, then check it again. We asked what an AI could safely take off their plate, and what must always stay with a person.</p>
          <p className="ps-lead">Our answer: let the AI read, check and draft; let the accountant decide. Every value is checked against the page, and nothing posts, pays or sends on its own.</p>
        </div>
        {/* TODO(team): swap this placeholder for the team photo. */}
        <div className="ps-photo ps-photo-placeholder" role="img" aria-label="Team photo placeholder">
          <Camera size={40} strokeWidth={1.6} aria-hidden="true" />
          [Team photo]
        </div>
      </section>

      <section aria-labelledby="journey-title" className="ps-wrap ps-section">
        <div className="ps-section-head">
          <span className="ps-eyebrow">Our journey</span>
          <h2 id="journey-title" className="ps-h2 ps-h2-sm">From first sprint to final demo.</h2>
        </div>
        <ol className="ps-journey">
          {JOURNEY.map((item) => (
            <li key={item.title} className={`ps-journey-item${item.now ? " is-now" : ""}`}>
              <span className="ps-journey-when">{item.when}</span>
              <span className="ps-journey-title">{item.title}</span>
              <span className="ps-journey-text">{item.text}</span>
            </li>
          ))}
        </ol>
      </section>

      <section id="team" aria-labelledby="team-title" className="ps-wrap ps-section">
        <div className="ps-section-head-row">
          <div className="ps-section-head">
            <span className="ps-eyebrow">The team</span>
            <h2 id="team-title" className="ps-h2 ps-h2-sm">Five people, one rule: people decide.</h2>
          </div>
          <span className="ps-muted ps-small">Swinburne University of Technology Sarawak</span>
        </div>
        <ul className="ps-team">
          {TEAM.map((member) => (
            <li key={member.name} className="ps-member">
              {member.photo ? (
                <Image className="ps-avatar ps-lift" src={member.photo} alt={member.name} width={160} height={160} />
              ) : (
                <div className="ps-avatar ps-photo ps-lift" role="img" aria-label={`Photo placeholder for ${member.name}`}>{member.name.slice(0, 1)}</div>
              )}
              <span className="ps-member-name">{member.name}</span>
              <span className="ps-member-role">{member.role}</span>
              <span className="ps-member-focus">{member.focus}</span>
            </li>
          ))}
        </ul>
      </section>

      <section id="saic" aria-labelledby="saic-title" className="ps-wrap ps-section">
        <div className="ps-saic">
          <div className="ps-stack">
            <span className="ps-eyebrow ps-eyebrow-dark">Our industry partner</span>
            <h2 id="saic-title" className="ps-h2 ps-h2-sm ps-on-dark">Shaped by SAIC&apos;s accountants.</h2>
            <p className="ps-lead ps-lead-dark">SAIC told us where the hours really go: typing documents, chasing clients for missing paperwork, and checking that the month is ready to close. Every feature in AccordAI answers one of those.</p>
            <blockquote className="ps-quote">
              <p className="ps-quote-main">“From Sarawak, We Shape What’s Next.”</p>
              <p className="ps-quote-sub">Intelligence with purpose. <b>Progress for Sarawak.</b></p>
              <footer className="ps-quote-cite">Sarawak Artificial Intelligence Centre (SAIC), saic.com.my</footer>
            </blockquote>
          </div>
          <div className="ps-saic-grid">
            <div className="ps-logo-tile ps-logo-tile-wide">
              <Image src={saicLogo} alt="Sarawak Artificial Intelligence Centre (SAIC) logo" sizes="(max-width: 760px) 80vw, 420px" />
            </div>
            <figure className="ps-saic-photo">
              <Image src={saicVisit} alt="AccordAI on the meeting-room screen at SAIC during our presentation on 25 Nov 2026" fill sizes="(max-width: 760px) 45vw, 240px" />
              <figcaption>At SAIC, 25 Nov 2026</figcaption>
            </figure>
            <div className="ps-logo-tile">
              <Image src={swinburneLogo} alt="Swinburne University of Technology Sarawak logo" unoptimized />
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="built-title" className="ps-wrap ps-section">
        <div className="ps-section-head">
          <span className="ps-eyebrow">How we built it</span>
          <h2 id="built-title" className="ps-h2 ps-h2-sm">Practical tools, careful choices.</h2>
        </div>
        <div className="ps-built">
          {BUILT.map(({ icon: Icon, title, text }) => (
            <div key={title} className="ps-card ps-lift ps-built-card">
              <span className="ps-stat-ic"><Icon size={22} aria-hidden="true" /></span>
              <span><b>{title}</b><span>{text}</span></span>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="about-cta-title" className="ps-wrap ps-section ps-section-last">
        <div className="ps-cta ps-cta-row">
          <div className="ps-stack">
            <h2 id="about-cta-title" className="ps-h2 ps-h2-sm ps-on-dark">Want to see it with your own documents?</h2>
            <p className="ps-cta-text">Register your company or write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
          </div>
          <div className="ps-actions">
            <Link className="ps-btn ps-btn-white" href={ROUTES.register}>Register company</Link>
            <Link className="ps-btn ps-btn-outline" href={ROUTES.tour}>Watch the tour</Link>
          </div>
        </div>
      </section>
    </PublicSite>
  );
}
