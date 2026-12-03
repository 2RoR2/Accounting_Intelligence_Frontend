import { actionIsRunnable, type InboxAction, type InboxItem } from "./inbox-contract";

/**
 * The AI Inbox as a small state machine, free of React so its rules can be tested:
 *  - Accept never runs anything by itself. It opens a confirmation naming the exact call; only `confirm()` runs it.
 *  - After a confirmed call succeeds the list is loaded again.
 *  - A draft has no action to run at all; the page offers Copy for it.
 *  - A 403 means AI_ASSIST is off: the phase becomes "off" and the page and menu hide the feature.
 *  - "Confirm all strong matches" follows the same rule for several proposals: one confirmation lists every one,
 *    and only `confirmBatch()` runs them, one at a time, stopping at the first that fails.
 */
export interface InboxDeps {
  load(): Promise<InboxItem[]>;
  run(action: InboxAction): Promise<void>;
  dismiss(id: string): Promise<void>;
}
export interface PendingAccept { item: InboxItem; action: InboxAction; running: boolean; error: string }
export interface BatchEntry { item: InboxItem; action: InboxAction }
/** Several accepts confirmed together. `done` counts the ones that already ran; a retry starts at the next one. */
export interface PendingBatch { entries: BatchEntry[]; running: boolean; done: number; error: string }
export interface InboxState {
  /** idle: nothing asked yet · loading · ready · off (assistant not turned on) · error (the first load failed) */
  phase: "idle" | "loading" | "ready" | "off" | "error";
  items: InboxItem[];
  error: string;
  pending: PendingAccept | null;
  /** The "confirm all" step, when open. Optional so callers that build a state by hand still type-check. */
  batch?: PendingBatch | null;
  /** Ids being dismissed, so a card can show it is busy. */
  dismissing: ReadonlySet<string>;
  notice: string;
}

const isOff = (error: unknown) => error instanceof Error && error.name === "AiAssistOffError";
const messageOf = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);

export class InboxFlow {
  private state: InboxState = { phase: "idle", items: [], error: "", pending: null, batch: null, dismissing: new Set(), notice: "" };
  private listeners = new Set<() => void>();
  private loads = 0;

  constructor(private readonly deps: InboxDeps) {}

  getState = (): InboxState => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private set(patch: Partial<InboxState>) { this.state = { ...this.state, ...patch }; this.listeners.forEach((listener) => listener()); }

  /** Load the list. A failed reload keeps what is on screen and reports the error beside it. */
  async refresh(): Promise<void> {
    const mine = ++this.loads;
    if (this.state.phase === "idle" || this.state.phase === "error") this.set({ phase: "loading", error: "" });
    try {
      const items = await this.deps.load();
      if (mine === this.loads) this.set({ phase: "ready", items, error: "" });
    } catch (error) {
      if (mine !== this.loads) return;
      if (isOff(error)) this.set({ phase: "off", items: [], error: "", pending: null });
      else this.set(this.state.phase === "ready"
        ? { error: messageOf(error, "Could not refresh the inbox.") }
        : { phase: "error", error: messageOf(error, "Could not load the inbox.") });
    }
  }

  /** Load once for the menu badge; later calls do nothing until the page refreshes. */
  ensureLoaded(): Promise<void> { return this.state.phase === "idle" ? this.refresh() : Promise.resolve(); }

  /** Step 1 of Accept: show what would run. Nothing is called. */
  requestAccept(item: InboxItem, action: InboxAction): boolean {
    if (item.draft || !actionIsRunnable(action)) return false;
    this.set({ pending: { item, action, running: false, error: "" }, notice: "" });
    return true;
  }

  cancel(): void {
    if (this.state.pending?.running || this.state.batch?.running) return;
    const ranSome = (this.state.batch?.done ?? 0) > 0;
    this.set({ pending: null, batch: null });
    // Part of a batch already ran: show the list as it is now.
    if (ranSome) void this.refresh();
  }

  /** Step 1 of "confirm all": list every accept that would run. Nothing is called. Drafts and non-API calls are left out. */
  requestAcceptMany(entries: readonly BatchEntry[]): boolean {
    const runnable = entries.filter(({ item, action }) => !item.draft && actionIsRunnable(action));
    if (runnable.length === 0) return false;
    this.set({ batch: { entries: runnable, running: false, done: 0, error: "" }, pending: null, notice: "" });
    return true;
  }

  /** Step 2 of "confirm all": run each listed accept in order, stop at the first failure, then refresh. */
  async confirmBatch(): Promise<boolean> {
    const batch = this.state.batch;
    if (!batch || batch.running) return false;
    let done = batch.done;
    this.set({ batch: { ...batch, running: true, error: "" } });
    for (; done < batch.entries.length; done += 1) {
      try {
        await this.deps.run(batch.entries[done].action);
      } catch (error) {
        if (isOff(error)) { this.set({ phase: "off", items: [], batch: null }); return false; }
        const failed = batch.entries[done].item.title;
        this.set({ batch: { ...batch, running: false, done, error: `${done} of ${batch.entries.length} done. Stopped at "${failed}": ${messageOf(error, "That did not work.")}` } });
        return false;
      }
      this.set({ batch: { ...batch, running: true, done: done + 1, error: "" } });
    }
    const count = batch.entries.length;
    this.set({ batch: null, notice: `Done: confirmed ${count} ${count === 1 ? "match" : "matches"}.` });
    await this.refresh();
    return true;
  }

  /** Step 2 of Accept: the person confirmed. Run the one listed call, then refresh. */
  async confirm(): Promise<boolean> {
    const pending = this.state.pending;
    if (!pending || pending.running) return false;
    this.set({ pending: { ...pending, running: true, error: "" } });
    try {
      await this.deps.run(pending.action);
    } catch (error) {
      if (isOff(error)) { this.set({ phase: "off", items: [], pending: null }); return false; }
      this.set({ pending: { ...pending, running: false, error: messageOf(error, "That did not work.") } });
      return false;
    }
    this.set({ pending: null, notice: `Done: ${pending.action.label}.` });
    await this.refresh();
    return true;
  }

  async dismiss(id: string): Promise<void> {
    if (this.state.dismissing.has(id)) return;
    this.set({ dismissing: new Set([...this.state.dismissing, id]), error: "", notice: "" });
    try {
      await this.deps.dismiss(id);
      this.set({ items: this.state.items.filter((item) => item.id !== id) });
    } catch (error) {
      this.set(isOff(error) ? { phase: "off", items: [] } : { error: messageOf(error, "Could not dismiss that suggestion.") });
    } finally {
      const next = new Set(this.state.dismissing);
      next.delete(id);
      this.set({ dismissing: next });
    }
  }

  clearNotice(): void { this.set({ notice: "" }); }
}
