import type { Metadata } from "next";
import { LegalPage } from "@/features/public-site/legal/legal-page";
import { TERMS_OF_USE } from "@/features/public-site/legal/terms-of-use";

export const metadata: Metadata = {
  title: "Terms of use | AccordAI",
  description: "The terms of use for the AccordAI test version, in English and Bahasa Malaysia.",
};

export default function Page() {
  return <LegalPage kind="terms" doc={TERMS_OF_USE} />;
}
