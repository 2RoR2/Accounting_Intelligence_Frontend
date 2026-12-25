import { Dashboard } from "@/features/common/dashboard/dashboard";
import { AuditPage, PerformancePage, ProcessingPage } from "@/features/common/monitoring/monitoring";
import { RecordsPage } from "@/features/common/records/records";
import { SettingsPage } from "@/features/common/settings/settings";
import { ProfilePage } from "@/features/common/settings/profile-page";
import { UserManagement } from "@/features/common/users/user-management";
import { PlatformStop } from "@/features/superadmin/platform-stop/platform-stop";
import { SupportSessionLayer, useSupportState } from "@/features/superadmin/support/support-session";
import { Approvals, Tenants } from "@/features/superadmin/tenants/management";
import type { User } from "@/types";

export function SuperAdminRoutes({ path, user }: { path: string[]; user: User }) {
  return <SupportSessionLayer user={user} path={path}><SuperAdminPage path={path} user={user} /></SupportSessionLayer>;
}

function SuperAdminPage({ path, user }: { path: string[]; user: User }) {
  const [, page, id] = path;
  // Processing, Performance and Audit show the support session's company and name it (SupportSessionLayer holds them back
  // without one).
  const { session } = useSupportState();
  const company = { tenantId: session?.tenantId, companyName: session?.tenantName };
  switch (page) {
    case "dashboard": return <Dashboard user={user} />;
    case "approvals": return <Approvals user={user} />;
    case "tenants": return <Tenants user={user} tenantId={id} />;
    case "platform-stop": return <PlatformStop user={user} />;
    case "users": return <UserManagement user={user} />;
    case "processing": return <ProcessingPage user={user} {...company} />;
    case "performance": return <PerformancePage user={user} companyName={company.companyName} />;
    case "reports": return <PerformancePage user={user} companyName={company.companyName} />;
    case "records": return <RecordsPage user={user} tenantId={id} />;
    case "audit": return <AuditPage user={user} {...company} />;
    case "profile": return <ProfilePage user={user} />;
    default: return <SettingsPage user={user} />;
  }
}
