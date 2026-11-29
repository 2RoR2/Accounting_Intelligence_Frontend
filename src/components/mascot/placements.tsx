"use client";
/** Ready-made puppies for the places the app shows one, so each host file needs only a one-line change. */
import { Mascot } from "./mascot";
import { useAssistantMascot, useMascotBus } from "./use-mascot";

/** The Ask AccordAI puppy: follows the assistant (busy, answered, declined, off) and page signals. Decorative. */
export function AssistantMascot({ size = 40, greet = false, className }: { size?: number; greet?: "always" | "once" | false; className?: string }) {
  const state = useAssistantMascot({ greet });
  return <Mascot state={state} size={size} decorative className={className} />;
}

/** "All caught up": a sleeping puppy over the empty-state message (it still celebrates or alerts on a page signal). */
export function MascotCaughtUp({ title = "All caught up", message }: { title?: string; message: string }) {
  const bus = useMascotBus();
  const state = bus.alerts > 0 ? "alert" : bus.signal ?? "sleeping";
  return (
    <div className="empty mascot-caught-up">
      <Mascot state={state} size={112} decorative />
      <h3>{title}</h3>
      <p>{message}</p>
    </div>
  );
}
