import Link from "next/link";
import type { ReactNode } from "react";
import { ShieldAlert } from "lucide-react";
import { CONTACT_EMAIL, ROUTES } from "../content";
import { PublicSite, SlimFooter } from "../site-chrome";
import type { LegalBlock, LegalDocument, LegalLang, LegalText } from "./types";

export type LegalKind = "privacy" | "terms";

const MARKER = /(\[\[[^\]]+\]\]|\{\{(?:email|privacy|terms)\}\})/;
const TO_CONFIRM: Record<LegalLang, string> = { en: "To confirm", ms: "Untuk disahkan" };
const LINK_TEXT: Record<LegalKind, Record<LegalLang, string>> = {
  privacy: { en: "privacy notice", ms: "notis privasi" },
  terms: { en: "terms of use", ms: "terma penggunaan" },
};
const PAGE_NAME: Record<LegalKind, string> = { privacy: "Privacy notice", terms: "Terms of use" };

/** Turns the content files' markers into elements (see ./types.ts). */
function inline(text: string, lang: LegalLang): ReactNode[] {
  return text
    .split(MARKER)
    .filter(Boolean)
    .map((part, key) => {
      if (part.startsWith("[[")) {
        return <mark key={key} className="ps-legal-todo">[{TO_CONFIRM[lang]}: {part.slice(2, -2)}]</mark>;
      }
      if (part === "{{email}}") return <a key={key} href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;
      if (part === "{{privacy}}" || part === "{{terms}}") {
        const page = part.slice(2, -2) as LegalKind;
        return <Link key={key} href={`${ROUTES[page]}#${lang}`}>{LINK_TEXT[page][lang]}</Link>;
      }
      return part;
    });
}

function Block({ block, lang }: { block: LegalBlock; lang: LegalLang }) {
  if (typeof block === "string") return <p>{inline(block, lang)}</p>;
  return <ul>{block.list.map((item) => <li key={item}>{inline(item, lang)}</li>)}</ul>;
}

function LegalArticle({ text }: { text: LegalText }) {
  const { lang } = text;
  return (
    <article id={lang} lang={lang} className="ps-legal-doc" aria-labelledby={`${lang}-title`}>
      <h2 id={`${lang}-title`} className="ps-legal-title">{text.title}</h2>
      <div className="ps-legal-warning" role="note">
        <ShieldAlert size={20} aria-hidden="true" />
        <div>
          <strong>{text.warning.title}</strong>
          <p>{text.warning.text}</p>
        </div>
      </div>
      <p className="ps-legal-draft">{text.draftNote}</p>
      <dl className="ps-legal-facts">
        {text.facts.map((fact) => (
          <div key={fact.label}>
            <dt>{fact.label}</dt>
            <dd>{inline(fact.value, lang)}</dd>
          </div>
        ))}
      </dl>
      {text.sections.map((section) => (
        <section key={section.id} id={`${lang}-${section.id}`} aria-labelledby={`${lang}-${section.id}-title`} className="ps-legal-section">
          <h3 id={`${lang}-${section.id}-title`}>{section.title}</h3>
          {section.blocks.map((block, index) => <Block key={index} block={block} lang={lang} />)}
        </section>
      ))}
    </article>
  );
}

/**
 * A legal page (LEGAL-01): the English text, then the Bahasa Malaysia text, each in its own article with `lang`
 * set and an anchor (#en, #ms) that the language switch jumps to.
 */
export function LegalPage({ kind, doc }: { kind: LegalKind; doc: LegalDocument }) {
  const other: LegalKind = kind === "privacy" ? "terms" : "privacy";
  const texts = [doc.en, doc.ms];
  return (
    <PublicSite
      page="legal"
      footer={<SlimFooter links={[{ href: ROUTES.home, label: "Home" }, { href: ROUTES[other], label: PAGE_NAME[other] }, { href: ROUTES.help, label: "Help" }]} />}
    >
      <div className="ps-wrap ps-legal">
        <header className="ps-legal-head">
          <h1 className="ps-page-title">
            {doc.en.title}
            <span className="ps-legal-alt" lang="ms">{doc.ms.title}</span>
          </h1>
          <nav aria-label="Language / Bahasa" className="ps-legal-langs">
            {texts.map((text) => (
              <a key={text.lang} href={`#${text.lang}`} lang={text.lang} hrefLang={text.lang}>{text.languageName}</a>
            ))}
          </nav>
        </header>
        {texts.map((text) => <LegalArticle key={text.lang} text={text} />)}
      </div>
    </PublicSite>
  );
}
