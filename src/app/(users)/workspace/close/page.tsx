import { Application } from "@/features/application";

// Month-end close assistant: readiness checks, missing documents, the client request list and sign-off.
export default function Page() {
  return <Application path={["workspace", "close"]} />;
}
