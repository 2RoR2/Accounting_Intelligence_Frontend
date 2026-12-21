import { Application } from "@/features/application";

// FE-01: the agent console (Activity, Shadow report, Tier map). Read-only. The accountant's /workspace/agents is
// served by the workspace catch-all page.
export default function Page() {
  return <Application path={["company", "agents"]} />;
}
