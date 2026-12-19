import type { Metadata } from "next";
import localFont from "next/font/local";

import "@/styles/common.css";
import "@/styles/landing.css";
import "@/styles/dashboard.css";
import "@/styles/theme.css";
import "@/styles/dashboard-home.css";
import "@/styles/dashboard-layout.css";
import "@/styles/latest-template.css";
import "@/styles/trace.css";
import "@/styles/dark-surfaces.css";
import "@/styles/assistant.css";
import "@/styles/figures.css";
import "@/styles/mascot.css";
import "@/styles/navigation.css";
import "@/styles/public-site.css";
import "@/styles/finance.css";

// The one typeface (UI-02): Geist, served from the repository (licence in ./fonts/OFL.txt). It sets --font-geist,
// which --font-sans in src/styles/tokens.css reads. One variable file covers weights 100 to 900.
const geist = localFont({
  src: "./fonts/geist-latin.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
  variable: "--font-geist",
});

export const metadata: Metadata = {
  title: "AccordAI | Accounting Intelligence",
  description:
    "AI-Driven Invoice Processing and Automated Record Standardisation. Company accounting intelligence platform.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={geist.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `(() => { try { const p = localStorage.getItem('accordai-theme') || 'system'; const d = p === 'dark' || (p === 'system' && matchMedia('(prefers-color-scheme: dark)').matches); document.documentElement.dataset.theme = d ? 'dark' : 'light'; document.documentElement.style.colorScheme = d ? 'dark' : 'light'; } catch (_) {} })();` }} />
      </head>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
