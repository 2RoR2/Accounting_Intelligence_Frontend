import type { StaticImageData } from "next/image";
import aiInbox from "@/images/public-site/ai-inbox.png";
import ask from "@/images/public-site/ask.png";
import close from "@/images/public-site/close.png";
import collections from "@/images/public-site/collections.png";
import report from "@/images/public-site/report.png";
import review from "@/images/public-site/review.png";
import senior from "@/images/public-site/senior.png";

/**
 * Public-site copy and data. Wording follows the approved design canvas
 * (landing-template/project/*.dc.html, version 17). Do not add figures or
 * claims here that are not in that design: tax is read as printed, never
 * calculated, and nothing is submitted to LHDN or MyInvois.
 */

// The tour is the 85-second "AccordAI story" cut, re-encoded to 720p H.264 (about 7 MB)
// with faststart so it begins playing before it has fully downloaded.
// Set this to "" to fall back to the "coming soon" note.
export const TOUR_VIDEO_URL = "/videos/accordai-story-720p.mp4";
// The live system the landing-page QR code opens (Vercel production).
export const LIVE_SITE_URL = "https://accounting-intelligence-frontend.vercel.app/";
export const TOUR_VIDEO_POSTER = "/videos/accordai-story-poster.jpg";

export const ROUTES = {
  home: "/",
  features: "/features",
  faq: "/faq",
  about: "/about-us",
  help: "/help",
  // LEGAL-01: the privacy notice and the terms of use, each in English and Bahasa Malaysia.
  privacy: "/privacy",
  terms: "/terms",
  login: "/login",
  // /company-registration redirects here; link to the target to skip the extra hop.
  register: "/request-access",
  tour: "/#video",
} as const;

export const CONTACT_EMAIL = "ai.adminportal@gmail.com";

export const SCREENS = {
  aiInbox,
  report,
} satisfies Record<string, StaticImageData>;

export type Slide = { title: string; img: StaticImageData; alt: string; caption: string };

export const WORKSPACE_SLIDES: Slide[] = [
  { title: "AI Inbox", img: aiInbox, alt: "AI Inbox with Fraud Shield cards", caption: "Fraud warnings, strong bank matches and month-end blockers in one list." },
  { title: "Document review", img: review, alt: "Document review beside the original bill", caption: "Every field next to the page it came from, with a suggested account and its reason." },
  { title: "Month-end close", img: close, alt: "Month-end close checks and missing documents", caption: "A ready-to-sign score and the documents to ask the client for." },
  { title: "Collections", img: collections, alt: "Collections reminder draft", caption: "Reminders by stage, part-payments counted, nothing sent without you." },
  { title: "Reports", img: report, alt: "Comparative profit and loss", caption: "Month to date against the same days last month, with Explain this report." },
  { title: "Ask AccordAI", img: ask, alt: "Ask AccordAI full screen", caption: "Ask your books; every figure links to its source." },
];

export type AiFeature = { title: string; text: string; img: StaticImageData; alt: string };

export const AI_FEATURES: AiFeature[] = [
  { title: "Fraud Shield", text: "Spots a changed bank account (…2093 → …4417) and near-duplicate invoices before you pay.", img: aiInbox, alt: "Fraud Shield warnings in the AI Inbox" },
  { title: "AI Inbox", text: "One list of what needs you now: fraud, strong bank matches, exceptions, month-end.", img: aiInbox, alt: "AI Inbox" },
  { title: "Suggested account", text: "Learned from your posted bills, with the reason, applied only when you say so.", img: review, alt: "Suggested account on a bill" },
  { title: "Month-end close", text: "A ready-to-sign score and the documents to ask the client for.", img: close, alt: "Month-end close page" },
  { title: "Collections", text: "Reminders by stage in English or Bahasa Melayu, promises to pay tracked.", img: collections, alt: "Collections reminder draft" },
  { title: "Ask AccordAI", text: "Ask your books in plain words; every figure links to its source.", img: ask, alt: "Ask AccordAI full screen" },
];

export type FeatureRow = {
  id: string;
  nav: string;
  eyebrow: string;
  title: string;
  lead: string;
  keywords: string[];
  ai: [bold: string, rest: string];
  you: [bold: string, rest: string];
  example: [key: string, rest: string];
  img: StaticImageData;
  alt: string;
  /** Wide crops (the senior review card) keep their own aspect ratio instead of a fixed-height crop. */
  natural?: boolean;
};

export const FEATURE_ROWS: FeatureRow[] = [
  { id: "capture", nav: "Capture", eyebrow: "Capture and read", title: "Every field, checked against the page", lead: "Upload a PDF, scan or phone photo. Each field sits next to the page it came from.", keywords: ["~8 s per document", "Personal numbers masked", "Images stay on our server"], ai: ["Reads every field:", "supplier, dates, lines, tax and total."], you: ["Confirm or correct", "the fields marked Please check."], example: ["Not on the page?", "The value is thrown away, never guessed."], img: review, alt: "Document review beside the original bill" },
  { id: "fraud", nav: "Fraud Shield", eyebrow: "Fraud Shield", title: "Catch fraud before you pay", lead: "Each new bill is compared with the supplier’s payment history.", keywords: ["Bank account changes", "Near-duplicate invoices", "Unusual new suppliers"], ai: ["Flags the risk", "with the evidence side by side."], you: ["Phone the supplier,", "then approve with a reason or set it aside."], example: ["…2093 → …4417", "Seladah Utilities’ bank account changed on BL-0098."], img: aiInbox, alt: "AI Inbox showing Fraud Shield warnings" },
  { id: "inbox", nav: "AI Inbox", eyebrow: "AI Inbox", title: "What needs you now, in one place", lead: "Everything that needs attention, riskiest first.", keywords: ["Fraud warnings", "Bank matches", "Month-end blockers"], ai: ["Sorts and explains", "each item in plain words."], you: ["Accept, dismiss or open.", "Nothing runs until you confirm."], example: ["7 items, 2 high", "1 strong bank match ready to accept."], img: aiInbox, alt: "AI Inbox summary tiles and cards" },
  { id: "account", nav: "Suggested account", eyebrow: "Suggested account", title: "Coding learned from your own books", lead: "Suggests the expense account from the supplier’s posted bills.", keywords: ["Learned from history", "Reason shown", "Every apply logged"], ai: ["Suggests the account", "and says why: “3 of the last 3”."], you: ["Apply, change or ignore.", ""], example: ["5000 Purchases", "for Pauh Builders Supply, high confidence."], img: review, alt: "Suggested account chip on a bill" },
  { id: "close", nav: "Month-end", eyebrow: "Month-end close", title: "Know when a month is ready to sign", lead: "Nine checks, a ready score and a list of documents to request.", keywords: ["9 checks", "Ready score", "Client request list"], ai: ["Finds the gaps:", "unbilled payments, late regular bills, cash without receipts."], you: ["Fix, request, sign off.", ""], example: ["6 of 9 checks pass", "October 2026, 1 document to ask the client for."], img: close, alt: "Month-end close page" },
  { id: "collections", nav: "Collections", eyebrow: "Collections", title: "Get paid without awkward chasing", lead: "Overdue customers ranked by amount and age.", keywords: ["English or Bahasa Melayu", "Friendly → firm → final", "Promises tracked"], ai: ["Drafts the reminder", "for each stage, counting part-payments."], you: ["Send it yourself", "by email or WhatsApp."], example: ["73 days late", "Kuini Office Works, final reminder."], img: collections, alt: "Collections reminder draft" },
  { id: "senior", nav: "Senior review", eyebrow: "Senior review", title: "A senior accountant’s second look", lead: "Checks posted books for what an experienced reviewer would question.", keywords: ["Unusual amounts", "Odd accounts", "Weekend postings"], ai: ["Flags what looks off", "with the numbers behind it."], you: ["Looks fine or Needs follow-up,", "with a note for the audit trail."], example: ["4× the usual", "a bill against the supplier’s median of the last 10."], img: senior, alt: "Senior review finding card", natural: true },
  { id: "reports", nav: "Reports", eyebrow: "Reports", title: "25+ reports that explain themselves", lead: "Statements, ageing, sales, purchases, cash and bank, all tying out.", keywords: ["25+ reports", "Explain this report", "Excel and PDF"], ai: ["Explains what changed,", "every figure linked to its source."], you: ["Export", "to Excel or a signed-off PDF."], example: ["RM 12,269.30 vs RM 11,670.00", "net profit, November to date against October."], img: report, alt: "Comparative profit and loss report" },
  { id: "ask", nav: "Ask AccordAI", eyebrow: "Ask AccordAI", title: "Ask your books in plain words", lead: "A full-screen assistant that never invents a number.", keywords: ["Answers from your books", "Ratios worked out", "Sources linked"], ai: ["Answers and explains", "terms and ratios from your figures."], you: ["Ask follow-ups", "and take the actions yourself."], example: ["Current ratio 1.73 : 1", "worked out from three figures."], img: ask, alt: "Ask AccordAI full screen" },
];

export const FAQ_CATEGORIES = [
  "All",
  "Getting started",
  "AI and accuracy",
  "Fraud and controls",
  "Security and privacy",
  "Tax and compliance",
  "Reports",
  "About the project",
] as const;

export type FaqCategory = (typeof FAQ_CATEGORIES)[number];

export type FaqItem = { cat: Exclude<FaqCategory, "All">; q: string; a: string };

export const FAQ_ITEMS: FaqItem[] = [
  { cat: "Getting started", q: "How do I start using AccordAI?", a: "Register your company, invite your accountant and local admin, then upload a supplier bill, invoice or receipt. It is read in about 8 seconds and lands in To review." },
  { cat: "Getting started", q: "Who does what?", a: "The accountant reviews and submits documents. A different person, the local admin, approves and posts them. Nobody can approve their own work." },
  { cat: "AI and accuracy", q: "How does AccordAI read a document?", a: "A PDF text layer is read directly; scans and photos go through OCR on our server. The AI then proposes each field, and every value must be found on the page." },
  { cat: "AI and accuracy", q: "What happens if the AI is wrong?", a: "A value that is not printed on the page is thrown away, not filled in. Fields the AI is unsure of say Please check, and a person confirms every document before it posts." },
  { cat: "AI and accuracy", q: "How accurate is it?", a: "On our held-out test set of 60 documents, 97.1% of fields were right when the AI answered, and 91.3% counting the 4 documents the free AI tier could not answer. Those went to review." },
  { cat: "Fraud and controls", q: "What does Fraud Shield check?", a: "A supplier bank account that differs from earlier paid bills, near-duplicate invoice numbers, unusual new suppliers and who submitted and approved. A flagged bill needs a written reason to approve." },
  { cat: "Fraud and controls", q: "Can AccordAI post, pay or send anything by itself?", a: "No. It reads, checks, drafts and explains. Posting, paying, sending emails and signing off a month are always done by a person, and logged." },
  { cat: "Security and privacy", q: "Is my data private?", a: "Personal and bank numbers are masked before any text reaches an AI model, document images never leave our server, and each company only sees its own data." },
  { cat: "Security and privacy", q: "How do people sign in?", a: "With a password; local admins also use a one-time code from an authenticator app. Every approval, override and AI question is kept in the audit trail." },
  { cat: "Tax and compliance", q: "Does AccordAI calculate or file tax?", a: "No. Tax is read as printed on the document and reported as recorded. AccordAI does not calculate tax, give tax advice or submit to MyInvois." },
  { cat: "Reports", q: "Which reports are included?", a: "More than 25: profit and loss, balance sheet, trial balance, ageing, cash flow, sales and purchases summaries, bank reconciliation and the Monthly Accounting Pack, with Excel and PDF export." },
  { cat: "Reports", q: "What does Explain this report do?", a: "It opens Ask AccordAI about that report and explains what changed, with every figure linked to its source in your books." },
  { cat: "About the project", q: "Who built AccordAI?", a: "A Swinburne University of Technology Sarawak final-year team, Jonathan, Rachel, Angeline, Aina and Aleeya, working with SAIC." },
];

export type TeamMember = { name: string; role: string; focus: string; photo?: StaticImageData };

// TODO(team): add `photo` (a static import, e.g. from src/images/public-site/team/) when the
// real photos arrive; until then each card shows the member's initial.
export const TEAM: TeamMember[] = [
  { name: "Jonathan", role: "Team lead", focus: "Architecture, AI features, integration, evaluation and project management" },
  { name: "Rachel", role: "Cybersecurity", focus: "Security controls, integration, repository and hosting" },
  { name: "Angeline", role: "UX and interface design", focus: "Accountant screens, interface design and live demo" },
  { name: "Aina", role: "Scrum Master", focus: "Validation and anomaly review" },
  { name: "Aleeya", role: "Ledger and data", focus: "Neon database, records and ledger data" },
];
