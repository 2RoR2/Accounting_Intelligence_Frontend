import type { Metadata } from "next";
import { AboutPage } from "@/features/public-site/about-page";

export const metadata: Metadata = {
  title: "About us | AccordAI",
  description: "AccordAI is a Swinburne University of Technology Sarawak final-year project, built with the accountants at SAIC.",
};

export default function Page() {
  return <AboutPage />;
}
