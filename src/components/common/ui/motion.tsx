// The two small motion parts of the plan's section 5.8 (UI-04). CSS only, on the motion tokens, and still with
// reduced motion set. Neither is placed on a screen yet; the packages that build those screens use them.
import { cn } from "@/lib/utils";

/**
 * The approval tick: a check that draws once, in --duration-base, beside its label. It draws when it first appears
 * (CSS @starting-style) and never again; with reduced motion it is simply there.
 */
export function ApprovalTick({ label = "Approved", className }: { label?: string; className?: string }) {
  return (
    <span data-slot="approval-tick" className={cn("inline-flex items-center gap-1.5 font-medium text-success", className)}>
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" className="shrink-0">
        <path
          d="M3.5 8.5l3 3 6-7"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
          className="transition-[stroke-dashoffset] duration-(--duration-base) ease-out [stroke-dasharray:1] [stroke-dashoffset:0] starting:[stroke-dashoffset:1] motion-reduce:transition-none"
        />
      </svg>
      <span>{label}</span>
    </span>
  );
}

/**
 * The working sign: three dots beside "Working" and the step's name while an agent task runs. It is the one kind of
 * loop the app allows (a loading sign), and it stops with the work: the page shows it only while the task runs.
 * Screen readers hear the words once, as a status; the dots are hidden from them.
 */
export function WorkingSign({ step, label = "Working", className }: { step?: string; label?: string; className?: string }) {
  return (
    <span role="status" data-slot="working-sign" className={cn("inline-flex items-center gap-2 text-sm text-ink-muted", className)}>
      <span aria-hidden="true" className="inline-flex items-center gap-1">
        {[0, 160, 320].map((delay) => (
          <span
            key={delay}
            className="size-1.5 rounded-full bg-current animate-pulse motion-reduce:animate-none"
            style={{ animationDelay: `${delay}ms` }}
          />
        ))}
      </span>
      <span>
        {label}
        {step ? (
          <>
            : <span className="text-ink">{step}</span>
          </>
        ) : null}
      </span>
    </span>
  );
}
