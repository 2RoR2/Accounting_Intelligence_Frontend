import type { Metadata } from "next";
import { FaqPage } from "@/features/public-site/faq-page";

export const metadata: Metadata = {
  title: "FAQ | AccordAI",
  description: "How AccordAI reads documents, keeps your data safe and leaves every decision with you.",
};

export default function Page() {
  return <FaqPage />;
}
