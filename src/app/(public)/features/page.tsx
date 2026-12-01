import type { Metadata } from "next";
import { FeaturesPage } from "@/features/public-site/features-page";

export const metadata: Metadata = {
  title: "Features | AccordAI",
  description: "AI that does the work up to the decision: the AI reads, checks, drafts and explains; the accountant decides.",
};

export default function Page() {
  return <FeaturesPage />;
}
