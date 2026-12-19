"use client";
import { useState } from "react";
import {
  BookOpen,
  ClipboardCheck,
  FileCheck2,
  Headphones,
  LifeBuoy,
  Mail,
  PhoneCall,
  ScanLine,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { Badge } from "@/components/common/ui";
import { CONTACT_EMAIL } from "@/features/public-site/content";

/**
 * Where the helpline points (FIX-02): the host's setting `NEXT_PUBLIC_SUPPORT_EMAIL` (read at build time), or, without
 * it, the contact address the public site already shows. There is no form: nothing here sends anything, so nothing
 * here may say that a request was received. A backend route that emails the team is a later choice (plan, FIX-02).
 */
const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || CONTACT_EMAIL;
const SUPPORT_MAILTO = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("AccordAI helpline")}`;

const TUTORIAL_STEPS = [
  {
    icon: Upload,
    title: "Upload source documents",
    detail:
      "Add invoices or supporting files from Upload. Supported formats appear in the workspace checklist.",
  },
  {
    icon: ScanLine,
    title: "Review AI extraction",
    detail:
      "Open Documents to inspect extracted fields, confidence signals, and any items flagged for attention.",
  },
  {
    icon: ShieldCheck,
    title: "Resolve exceptions",
    detail:
      "Use Exceptions to correct mismatches, assign ownership, and keep every change audit-ready.",
  },
  {
    icon: FileCheck2,
    title: "Confirm standardised records",
    detail:
      "Validated entries land in Standardised Records, ready for reporting and downstream accounting use.",
  },
  {
    icon: ClipboardCheck,
    title: "Govern access and approvals",
    detail:
      "Company admins manage users and rules. Platform admins review company registration requests.",
  },
] as const;

type HelpTab = "tutorial" | "helpline";

export function HelpCenter({
  compact = false,
  defaultTab = "tutorial",
}: {
  compact?: boolean;
  defaultTab?: HelpTab;
}) {
  const [tab, setTab] = useState<HelpTab>(defaultTab);

  return (
    <div className={`help-center ${compact ? "compact" : ""}`}>
      {!compact && (
        <div className="help-intro">
          <span className="help-intro-icon">
            <LifeBuoy size={22} />
          </span>
          <div>
            <h2>What do you need help with?</h2>
            <p>
              Follow the guided tutorial for Accounting Intelligence, or email
              the AccordAI support team.
            </p>
          </div>
        </div>
      )}

      <div className="help-tabs" role="tablist" aria-label="Help options">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "tutorial"}
          className={tab === "tutorial" ? "active" : ""}
          onClick={() => setTab("tutorial")}
        >
          <BookOpen size={15} /> Tutorial
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "helpline"}
          className={tab === "helpline" ? "active" : ""}
          onClick={() => setTab("helpline")}
        >
          <Headphones size={15} /> Helpline
        </button>
      </div>

      {tab === "tutorial" ? (
        <div className="help-tutorial" role="tabpanel">
          <div className="help-tutorial-banner">
            <Badge>GUIDED WALKTHROUGH</Badge>
            <p>
              Complete these steps to move from first upload to a trusted
              standardised accounting record.
            </p>
          </div>
          <ol className="help-steps">
            {TUTORIAL_STEPS.map((step, index) => {
              const Icon = step.icon;
              return (
                <li key={step.title}>
                  <span className="help-step-index">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="help-step-icon">
                    <Icon size={18} />
                  </span>
                  <div>
                    <strong>{step.title}</strong>
                    <p>{step.detail}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      ) : (
        <div className="help-helpline grid gap-4" role="tabpanel">
          <div className="help-helpline-banner">
            <PhoneCall size={18} />
            <div>
              <strong>Company helpline</strong>
              <span>
                Email the AccordAI support team. Typical response window: next
                business day.
              </span>
            </div>
          </div>
          <p className="text-sm">
            Write to <strong>{SUPPORT_EMAIL}</strong>. Say which page you were
            on, what you expected and what happened. Do not send passwords,
            one-time codes or client documents by email.
          </p>
          <a className="btn primary full" href={SUPPORT_MAILTO}>
            Email support <Mail size={15} />
          </a>
        </div>
      )}
    </div>
  );
}
