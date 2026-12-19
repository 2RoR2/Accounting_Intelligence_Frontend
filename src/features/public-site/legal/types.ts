/**
 * The shape of the legal texts (LEGAL-01). Each document holds one object per language, with the same sections
 * in the same order; tests/legal-pages.test.ts checks that they match.
 *
 * Inline markers, turned into elements by legal-page.tsx:
 * - `[[...]]` is a fact still to be confirmed. It shows as highlighted "[To confirm: ...]" text, so a draft can
 *   never pass for final wording. docs/specs/LEGAL-01.md lists every one.
 * - `{{email}}` is the contact address (CONTACT_EMAIL), `{{privacy}}` and `{{terms}}` link to the other page.
 */
export type LegalLang = "en" | "ms";

/** A paragraph, or a bulleted list of items. */
export type LegalBlock = string | { list: string[] };

export type LegalSection = { id: string; title: string; blocks: LegalBlock[] };

export type LegalText = {
  lang: LegalLang;
  /** The language's own name, for the language switch. */
  languageName: string;
  title: string;
  /** Says the wording is a draft that is not yet approved. */
  draftNote: string;
  facts: { label: string; value: string }[];
  /** The UAT warning: demo data only, no real documents. */
  warning: { title: string; text: string };
  sections: LegalSection[];
};

export type LegalDocument = { en: LegalText; ms: LegalText };
