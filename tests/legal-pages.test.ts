import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PRIVACY_NOTICE } from "../src/features/public-site/legal/privacy-notice";
import { TERMS_OF_USE } from "../src/features/public-site/legal/terms-of-use";
import type { LegalBlock, LegalDocument, LegalText } from "../src/features/public-site/legal/types";

// LEGAL-01: the privacy notice and the terms, in English and Bahasa Malaysia (Act 709, section 7).
const DOCUMENTS: [string, LegalDocument][] = [["privacy notice", PRIVACY_NOTICE], ["terms of use", TERMS_OF_USE]];

const blockText = (block: LegalBlock) => (typeof block === "string" ? block : block.list.join("\n"));
const allText = (text: LegalText) =>
  [text.title, text.draftNote, ...text.facts.map((fact) => fact.value), text.warning.title, text.warning.text,
    ...text.sections.flatMap((section) => [section.title, ...section.blocks.map(blockText)])].join("\n");
const markers = (value: string, pattern: RegExp) => value.match(pattern)?.length ?? 0;
const section = (text: LegalText, id: string) => text.sections.find((item) => item.id === id);

for (const [name, doc] of DOCUMENTS) {
  test(`the ${name} has the same sections in both languages`, () => {
    assert.equal(doc.en.lang, "en");
    assert.equal(doc.ms.lang, "ms");
    assert.deepEqual(doc.ms.sections.map((item) => item.id), doc.en.sections.map((item) => item.id));
    assert.equal(doc.ms.facts.length, doc.en.facts.length);
    for (const english of doc.en.sections) {
      const malay = section(doc.ms, english.id)!;
      // Same paragraphs and list lengths, so a sentence added in one language is not missing from the other.
      assert.deepEqual(malay.blocks.map((block) => (typeof block === "string" ? "p" : block.list.length)),
        english.blocks.map((block) => (typeof block === "string" ? "p" : block.list.length)), `section ${english.id}`);
      const en = english.blocks.map(blockText).join("\n");
      const ms = malay.blocks.map(blockText).join("\n");
      assert.equal(markers(ms, /\[\[/g), markers(en, /\[\[/g), `placeholders in section ${english.id}`);
      assert.equal(markers(ms, /\{\{\w+\}\}/g), markers(en, /\{\{\w+\}\}/g), `links in section ${english.id}`);
    }
  });

  test(`the ${name} says the test version holds demo data and real documents must not be uploaded`, () => {
    assert.match(doc.en.warning.text, /demo data only/);
    assert.match(doc.en.warning.text, /Do not upload real/);
    assert.match(doc.ms.warning.text, /data demo/);
    assert.match(doc.ms.warning.text, /Jangan muat naik/);
    assert.match(doc.en.draftNote, /not yet been approved/);
    assert.match(doc.ms.draftNote, /belum diluluskan/);
  });

  test(`the ${name} writes no email address, and its placeholders are closed`, () => {
    for (const text of [doc.en, doc.ms]) {
      const value = allText(text);
      // The contact is {{email}}, rendered from CONTACT_EMAIL; an address typed here would go stale.
      assert.doesNotMatch(value, /@/);
      assert.equal(markers(value, /\[\[/g), markers(value, /\]\]/g));
      assert.doesNotMatch(value, /\{\{(?!email\}\}|privacy\}\}|terms\}\})/);
    }
  });
}

test("the privacy notice covers what Act 709 section 7(1) lists", () => {
  for (const text of [PRIVACY_NOTICE.en, PRIVACY_NOTICE.ms]) {
    // The data, its source, the purposes, who receives it, whether it is required, the choices,
    // the right of access and correction, and a contact.
    for (const id of ["data", "source", "purposes", "recipients", "required", "choices", "rights", "contact"]) {
      assert.ok(section(text, id), `${text.lang}: section ${id}`);
    }
    const rights = section(text, "rights")!.blocks.map(blockText).join("\n");
    assert.match(rights, /\{\{email\}\}/);
    assert.match(rights, /30/);
    assert.match(rights, /34/);
    // The hosts and the model provider are named among the recipients.
    const recipients = section(text, "recipients")!.blocks.map(blockText).join("\n");
    for (const provider of ["Vercel", "Render", "Neon", "Brevo", "Groq"]) assert.match(recipients, new RegExp(provider));
  }
});

test("the footer and the sign-in page link to both pages", () => {
  // content.ts imports images, which Node cannot load, so it is read as text.
  const content = readFileSync("src/features/public-site/content.ts", "utf8");
  assert.match(content, /privacy: "\/privacy",/);
  assert.match(content, /terms: "\/terms",/);
  const chrome = readFileSync("src/features/public-site/site-chrome.tsx", "utf8");
  assert.match(chrome, /<Link href=\{ROUTES\.privacy\}>Privacy<\/Link>/);
  assert.match(chrome, /<Link href=\{ROUTES\.terms\}>Terms<\/Link>/);
  assert.doesNotMatch(chrome, /<span>Privacy · Terms<\/span>/);
  const signIn = readFileSync("src/features/auth/public-pages.tsx", "utf8");
  assert.match(signIn, /<Link href="\/privacy" className="form-legal-link">Privacy notice<\/Link>/);
  assert.match(signIn, /<Link href="\/terms" className="form-legal-link">Terms of use<\/Link>/);
  for (const page of ["privacy", "terms"]) {
    assert.match(readFileSync(`src/app/(public)/${page}/page.tsx`, "utf8"), /<LegalPage kind=/);
  }
});
