# FE-06 screen brief: close board and evidence packs

Wireframe: [FE-06-wireframe.png](FE-06-wireframe.png), at 1440 and 375 pixels. It waits for Jonathan's approval.

**Who and why.** An accountant or a local admin, in the first days of the next month, asks: what is late or wrong, what
do I sign now, and where is the proof?

**Where.** The existing Close page (`/workspace/close` and `/company/close`). No new page and no menu change.

**Order on the page**

1. Needs attention: overdue, failing and reopened steps. Left out when there are none.
2. Close steps: the other steps in working order, with owner, due day, status, proof and action.
3. The score and the month's sign-off, as today.
4. Missing documents, as today.
5. The nine or ten checks, folded, because the steps already show each one. They open if the steps cannot load.

**Actions.** Sign a step, with an optional note. Reopen a done step, with a reason. Open a pack, download its PDF or
workbook. Build a bank reconciliation pack. The backend decides who may do each; the page only shows what it allows.

**Rules.** An agent's tick is indigo and names the agent. Signing a step never closes the month. A pack that is not
reviewed is shown as not yet proof. On a phone each step stacks and nothing scrolls sideways. No animation.

**States.** Loading, failed with a retry, no accounting period, a closed month with no stored steps, and no pack.

## Choices for the owner

| Question | Recommended |
|---|---|
| Fold today's check list under the steps? | Yes, or every check shows twice |
| Add "Build pack"? The package text says only "opens and downloads", but no screen can make a pack today | Yes, for the bank reconciliation step only |
| Say on the sign-off box and dialog when steps are still open, without blocking? | Yes |
