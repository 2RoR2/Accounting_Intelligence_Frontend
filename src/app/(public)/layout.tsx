// UI-06: the public site's own stylesheet. Every rule in public-site.css is scoped under .ps, so only the public pages
// need it, and the signed-in app no longer loads it. The rest still comes from the root layout: landing.css is used by
// the app as well, and in a production build Next.js merges the files both sides import into one chunk placed first,
// which reordered the app's stylesheets when the app's files moved into group layouts (measured on the baseline).
import "@/styles/public-site.css";

/** The public pages' group adds a stylesheet, no markup. */
export default function PublicLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
