import type { Metadata } from "next";
import { LegalPage } from "@/features/public-site/legal/legal-page";
import { PRIVACY_NOTICE } from "@/features/public-site/legal/privacy-notice";

export const metadata: Metadata = {
  title: "Privacy notice | AccordAI",
  description: "What AccordAI does with personal data, in English and Bahasa Malaysia.",
};

export default function Page() {
  return <LegalPage kind="privacy" doc={PRIVACY_NOTICE} />;
}
