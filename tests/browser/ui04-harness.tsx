// UI-04: a standalone page for ui04-primitives.spec.ts. It renders the shared Modal, the confirm box and the two
// motion parts with synthetic text only; no backend, session or application route is involved.
import React from "react";
import { createRoot } from "react-dom/client";
import { Badge, Field, Modal, Panel, useConfirm } from "../../src/components/common/ui";
import { ApprovalTick, WorkingSign } from "../../src/components/common/ui/motion";

type Harness = { answers: boolean[]; closes: number; setBusy: (busy: boolean) => void };
declare global {
  interface Window {
    ui04: Harness;
  }
}

function Page() {
  const { confirm, confirmBox } = useConfirm();
  const [modal, setModal] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [approved, setApproved] = React.useState(false);
  const [working, setWorking] = React.useState(false);
  window.ui04.setBusy = setBusy;
  const ask = async () => {
    const answer = await confirm({
      title: "Remove the synthetic attachment?",
      description: "It will no longer be listed on this record.",
      confirmLabel: "Remove",
      tone: "danger",
    });
    window.ui04.answers.push(answer);
  };
  return (
    <main className="main">
      <Panel title="Synthetic panel" subtitle="Shared components on the shadcn parts">
        <div className="panel-body">
          <Badge>PAID</Badge> <Badge>PENDING_REVIEW</Badge>
          <Field label="Synthetic name *" hint="As on the invoice.">
            <input />
          </Field>
        </div>
      </Panel>
      <button type="button" onClick={ask}>Ask</button>
      <button type="button" onClick={() => setModal(true)}>Open modal</button>
      <button type="button" onClick={() => setApproved(true)}>Approve</button>
      <button type="button" onClick={() => setWorking((value) => !value)}>Toggle work</button>
      {approved && <ApprovalTick />}
      {working && <WorkingSign step="Reading the invoice" />}
      {modal && (
        <Modal
          title="Synthetic dialog"
          closeDisabled={busy}
          onClose={() => {
            window.ui04.closes += 1;
            setModal(false);
          }}
        >
          <div className="panel-body">
            <input aria-label="Synthetic field" />
          </div>
        </Modal>
      )}
      {confirmBox}
    </main>
  );
}

window.ui04 = { answers: [], closes: 0, setBusy: () => {} };
// With html[data-shell] set ("light" or "dark"), the page sits in the app shell class the old CSS scopes rules to.
const shell = document.documentElement.dataset.shell;
const page = shell === undefined ? <Page /> : <div className={`app-shell${shell === "dark" ? " theme-dark" : ""}`}><Page /></div>;
createRoot(document.getElementById("root")!).render(page);
