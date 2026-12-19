"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Menu, X } from "lucide-react";
import accordAiLogo from "@/images/AccordAI_logo.png";
import { CONTACT_EMAIL, ROUTES } from "./content";

export type SitePage = "home" | "features" | "faq" | "about" | "legal";

const NAV_LINKS: { page: SitePage; href: string; label: string }[] = [
  { page: "home", href: ROUTES.home, label: "Home" },
  { page: "features", href: ROUTES.features, label: "Features" },
  { page: "faq", href: ROUTES.faq, label: "FAQ" },
  { page: "about", href: ROUTES.about, label: "About us" },
];

/** Blue dot that follows a mouse and grows over links and buttons. Fine pointers only. */
function SiteCursor() {
  const dot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = dot.current;
    if (!el) return;
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    const hide = () => { el.dataset.visible = "false"; };
    const move = (event: PointerEvent) => {
      if (!fine.matches || event.pointerType !== "mouse") return hide();
      const target = event.target instanceof Element ? event.target : null;
      el.dataset.over = target?.closest("a, button, input, select, textarea, label, summary, [role='tab']") ? "true" : "false";
      el.dataset.visible = "true";
      el.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0) translate(-50%, -50%)`;
    };
    const onChange = () => { if (!fine.matches) hide(); };
    document.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("mouseleave", hide);
    window.addEventListener("blur", hide);
    fine.addEventListener("change", onChange);
    return () => {
      document.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("mouseleave", hide);
      window.removeEventListener("blur", hide);
      fine.removeEventListener("change", onChange);
    };
  }, []);
  return <div ref={dot} className="ps-cursor" aria-hidden="true" data-visible="false" data-over="false" />;
}

function SiteNav({ page }: { page: SitePage }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  const close = () => setOpen(false);
  return (
    <div className="ps-wrap ps-nav-wrap">
      <nav aria-label="Main" className="ps-nav" data-open={open ? "true" : "false"}>
        <Link href={ROUTES.home} className="ps-nav-brand" onClick={close}>
          <Image src={accordAiLogo} alt="AccordAI" width={54} height={36} priority />
        </Link>
        <button
          type="button"
          className="ps-nav-toggle"
          aria-expanded={open}
          aria-controls="ps-nav-menu"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          <span>Menu</span>
        </button>
        <div id="ps-nav-menu" className="ps-nav-menu">
          <div className="ps-nav-links">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.page}
                href={link.href}
                className={`ps-navlink${link.page === page ? " on" : ""}`}
                aria-current={link.page === page ? "page" : undefined}
                onClick={close}
              >
                {link.label}
              </Link>
            ))}
          </div>
          <div className="ps-nav-actions">
            <Link href={ROUTES.help} className="ps-navlink" onClick={close}>Help</Link>
            <Link href={ROUTES.login} className="ps-btn ps-btn-outline" onClick={close}>Log in</Link>
            <Link href={ROUTES.register} className="ps-btn ps-btn-primary" onClick={close}>Register company</Link>
          </div>
        </div>
      </nav>
    </div>
  );
}

export function FullFooter({ onPage }: { onPage: boolean }) {
  // On the landing page the in-page sections are plain anchors; elsewhere they point back home.
  const home = onPage ? "" : "/";
  return (
    <footer className="ps-dark ps-footer">
      <div className="ps-wrap ps-footer-grid">
        <div className="ps-footer-brand">
          <Image src={accordAiLogo} alt="AccordAI" width={96} height={64} />
          <p>AI-assisted accounting for firms that need clarity, control and dependable records. Built with SAIC by a Swinburne Sarawak team.</p>
          <a className="ps-footer-mail" href={`mailto:${CONTACT_EMAIL}`}>Contact us: {CONTACT_EMAIL}</a>
        </div>
        <div className="ps-footer-col">
          <span className="ps-footer-head">PRODUCT</span>
          <Link href={ROUTES.features}>Features</Link>
          <Link href={ROUTES.features}>AI features</Link>
          <a href={`${home}#reports-title`}>Reports</a>
          <a href={`${home}#trust-title`}>Security and trust</a>
        </div>
        <div className="ps-footer-col">
          <span className="ps-footer-head">RESOURCES</span>
          <Link href={ROUTES.faq}>FAQ</Link>
          <a href={`${home}#video`}>90-second tour</a>
          <Link href={ROUTES.help}>Help and support</Link>
          <Link href={ROUTES.help}>User guide</Link>
        </div>
        <div className="ps-footer-col">
          <span className="ps-footer-head">GET STARTED</span>
          <Link href={ROUTES.register}>Register company</Link>
          <Link href={ROUTES.login}>Log in</Link>
        </div>
        <div className="ps-footer-col">
          <span className="ps-footer-head">THE TEAM</span>
          <span className="ps-footer-team">Jonathan · Rachel · Angeline · Aina · Aleeya</span>
          <span className="ps-footer-note">Swinburne Sarawak × SAIC</span>
        </div>
      </div>
      <div className="ps-wrap ps-footer-base">
        <span>© 2026 AccordAI · v1.0 · final demo 2 Dec 2026</span>
        <span>Accounting Intelligence platform</span>
        <span>
          <Link href={ROUTES.privacy}>Privacy</Link>
          {" · "}
          <Link href={ROUTES.terms}>Terms</Link>
        </span>
      </div>
    </footer>
  );
}

export function SlimFooter({ links }: { links: { href: string; label: string }[] }) {
  return (
    <footer className="ps-slim-footer">
      <div className="ps-wrap ps-slim-footer-row">
        <span>© 2026 AccordAI · Swinburne Sarawak × SAIC</span>
        <span>
          {links.map((link, index) => (
            <span key={link.href}>
              {index > 0 && " · "}
              <Link href={link.href}>{link.label}</Link>
            </span>
          ))}
        </span>
      </div>
    </footer>
  );
}

export function PublicSite({
  page,
  announcement,
  footer,
  children,
}: {
  page: SitePage;
  announcement?: ReactNode;
  footer: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="ps">
      <a className="ps-skip" href="#ps-main">Skip to content</a>
      <SiteCursor />
      {announcement}
      <SiteNav page={page} />
      <main id="ps-main" tabIndex={-1}>{children}</main>
      {footer}
    </div>
  );
}
