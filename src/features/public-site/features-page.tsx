import Image from "next/image";
import Link from "next/link";
import { FEATURE_ROWS, ROUTES } from "./content";
import { PublicSite, SlimFooter } from "./site-chrome";

export function FeaturesPage() {
  return (
    <PublicSite
      page="features"
      footer={<SlimFooter links={[{ href: ROUTES.home, label: "Home" }, { href: ROUTES.faq, label: "FAQ" }]} />}
    >
      <header className="ps-wrap ps-page-head">
        <span className="ps-eyebrow">Features</span>
        <h1 className="ps-page-title">AI that does the work <span className="ps-blue">up to the decision.</span></h1>
        <p className="ps-lead">Every feature follows one rule: the AI reads, checks, drafts and explains. The accountant decides, and every decision is logged.</p>
      </header>

      <div className="ps-segbar-wrap">
        <nav aria-label="Feature sections" className="ps-segbar">
          {FEATURE_ROWS.map((row) => (
            <a key={row.id} className="ps-seg" href={`#${row.id}`}><span className="ps-seg-dot" aria-hidden="true" />{row.nav}</a>
          ))}
        </nav>
      </div>

      {FEATURE_ROWS.map((row, index) => (
        <section key={row.id} id={row.id} aria-labelledby={`${row.id}-title`} className="ps-wrap ps-feature">
          <div className={`ps-feature-row${index % 2 ? " is-flipped" : ""}`}>
            <div className="ps-feature-copy">
              <span className="ps-eyebrow">{row.eyebrow}</span>
              <h2 id={`${row.id}-title`} className="ps-h2 ps-h2-sm">{row.title}</h2>
              <p className="ps-lead">{row.lead}</p>
              <ul className="ps-kws" aria-label="Key points">
                {row.keywords.map((keyword) => (
                  <li key={keyword} className="ps-kw"><span className="ps-kw-dot" aria-hidden="true" />{keyword}</li>
                ))}
              </ul>
              <div className="ps-pair">
                <div className="ps-pair-ai">
                  <div className="ps-tag">The AI</div>
                  <p><b>{row.ai[0]}</b>{row.ai[1] && ` ${row.ai[1]}`}</p>
                </div>
                <div className="ps-pair-you">
                  <div className="ps-tag">You decide</div>
                  <p><b>{row.you[0]}</b>{row.you[1] && ` ${row.you[1]}`}</p>
                </div>
              </div>
              <p className="ps-example">
                <span className="ps-example-tag">Example</span>
                <span className="ps-example-key ps-num">{row.example[0]}</span>
                <span>{row.example[1]}</span>
              </p>
            </div>
            <Image className={`ps-feature-shot${row.natural ? " is-natural" : ""}`} src={row.img} alt={row.alt} sizes="(max-width: 900px) 100vw, 560px" />
          </div>
        </section>
      ))}

      <section aria-labelledby="features-cta-title" className="ps-wrap ps-section ps-section-last">
        <div className="ps-banner">
          <div className="ps-stack ps-banner-copy">
            <h2 id="features-cta-title" className="ps-h2 ps-h2-sm ps-on-dark">AI suggests. People decide.</h2>
            <p className="ps-lead ps-lead-dark">Values checked against the page, no invented figures, nothing posted, paid or sent on its own, tax read as printed.</p>
          </div>
          <div className="ps-actions">
            <Link className="ps-btn ps-btn-primary" href={ROUTES.register}>Register company</Link>
            <Link className="ps-btn ps-btn-ghost" href={ROUTES.faq}>Read the FAQ</Link>
          </div>
        </div>
      </section>
    </PublicSite>
  );
}
