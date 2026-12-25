"use client";
import { useRef, useState, type FormEvent } from "react";
import { Pencil, Plus, UserPlus } from "lucide-react";
import type { InvitedUser, User, UserStatus } from "@/types";
import { useResource } from "@/features/common/hooks/use-resource";
import { getTenants, requestAccountLimit } from "@/lib/api/tenant.service";
import {
  addCompanyUser,
  changeUserStatus,
  getTenantUsers,
  inviteAccountant,
  requestCompanyUser,
  resendInvitation,
  updateAccountantCredentials,
  type CompanyUserRequest,
  type CompanyUserRole,
} from "@/lib/api/user.service";
import { useFreshCode } from "@/features/common/agents/step-up";
import { formatDateTime } from "@/lib/format";
import {
  InvitationLinkModal,
  invitationMessage,
  inviterName,
  undeliveredInvitation,
  type UndeliveredInvitation,
} from "@/features/common/users/invitation-link";
import {
  AccountUsage,
  Badge,
  DataTable,
  ErrorState,
  Field,
  Filter,
  LoadingState,
  Modal,
  PageHeader,
  Panel,
  SearchInput,
  Toast,
  formatDate,
} from "@/components/common/ui";
import { WorkflowControls } from "@/features/common/workflow/workflow-controls";
const ROLE_NAMES: Record<CompanyUserRole, string> = { LOCAL_ADMIN: "Company Admin", ACCOUNTANT: "Accountant" };

/**
 * RBAC-05: the Company Admin asks the platform to add a person. The form stays mounted while the fresh-code prompt is
 * open, so nothing typed is lost. The address and the reason live in this dialog only.
 */
function RequestPersonModal({ user, onClose }: { user: User; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [asked, setAsked] = useState<CompanyUserRequest>();
  const sending = useRef(false);
  const freshCode = useFreshCode();
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending.current) return;
    sending.current = true;
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setProblem("");
    try {
      setAsked(await freshCode.run(() =>
        requestCompanyUser(user, String(f.get("email")), String(f.get("role")) as CompanyUserRole, String(f.get("reason")))));
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      <Modal title="Request a person" onClose={onClose} closeDisabled={busy}>
        {asked ? (
          <div className="panel-body">
            <p role="status">
              The platform admin can now add {asked.email} as {ROLE_NAMES[asked.role]}, until{" "}
              <strong>{formatDateTime(asked.expiresAt)}</strong>. They must use the same email and role.
            </p>
            <div className="modal-actions">
              <button type="button" className="btn primary" autoFocus onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <form className="panel-body" onSubmit={submit}>
            <p>Ask AccordAI’s platform admin to add a person to your company.</p>
            <Field label="Company email *">
              <input name="email" type="email" required />
            </Field>
            <Field label="Role *" hint="An accountant can be invited directly with “Invite accountant”.">
              <select name="role" required defaultValue="LOCAL_ADMIN">
                <option value="LOCAL_ADMIN">{ROLE_NAMES.LOCAL_ADMIN}</option>
                <option value="ACCOUNTANT">{ROLE_NAMES.ACCOUNTANT}</option>
              </select>
            </Field>
            <Field label="Reason *" hint="Up to 2,000 characters. It is kept in the audit log.">
              <textarea name="reason" required maxLength={2000} />
            </Field>
            {problem && <ErrorState message={problem} />}
            <div className="modal-actions">
              <button className="btn" type="button" disabled={busy} onClick={onClose}>
                Cancel
              </button>
              <button className="btn primary" disabled={busy}>
                {busy ? "Sending…" : "Send request"}
              </button>
            </div>
          </form>
        )}
      </Modal>
      {freshCode.dialog}
    </>
  );
}

export function UserManagement({
  user,
  tenantId,
}: {
  user: User;
  tenantId?: string;
}) {
  const admin = user.role === "SUPER_ADMIN";
  const canManage = user.role === "LOCAL_ADMIN";
  const { data, error, loading, refresh } = useResource(
    async () => ({
      users: await getTenantUsers(user, tenantId),
      tenants: user.role === "ACCOUNTANT" ? [] : await getTenants(user),
    }),
    `${user.id}:${tenantId}`,
  );
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [modal, setModal] = useState<"invite" | "limit" | "add">();
  const [confirm, setConfirm] = useState<{ user: User; status: UserStatus }>();
  const [view, setView] = useState<User>();
  const [edit, setEdit] = useState<User>();
  const [failure, setFailure] = useState("");
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [undelivered, setUndelivered] = useState<UndeliveredInvitation>();
  if (loading) return <LoadingState />;
  if (error || !data) return <ErrorState message={error} retry={refresh} />;
  const tenant = data.tenants.find((t) => t.id === (tenantId ?? user.tenantId));
  const used = data.users.filter((u) =>
    ["ACTIVE", "INVITED"].includes(u.status),
  ).length;
  const full = !!tenant && used >= tenant.accountLimit;
  // Outside a support session a Super Admin's answer has no invitation or sign-in fields: they are not known, not empty.
  const dated = data.users.every((u) => u.invitedAt !== undefined);
  // Super Admin adds Company Admins or Accountants from a company's Users tab.
  const canAdd = admin && !!tenantId && !!tenant;
  async function run(op: () => Promise<unknown>, message: string) {
    setBusy(true);
    try {
      const result = await op();
      const invited = result && typeof result === "object" && "invitation" in result ? (result as InvitedUser) : undefined;
      setToast(invited ? invitationMessage(invited.invitation, invited.email) : message);
      setUndelivered(invited && undeliveredInvitation(invited.invitation, invited.email, window.location.origin));
      setFailure("");
      setModal(undefined);
      setConfirm(undefined);
      setEdit(undefined);
      await refresh();
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void run(
      () =>
        modal === "invite"
          ? inviteAccountant(
              user,
              String(f.get("name")),
              String(f.get("email")),
            )
          : modal === "add" && tenantId
            ? addCompanyUser(
                user,
                tenantId,
                String(f.get("name")),
                String(f.get("email")),
                String(f.get("role")) as CompanyUserRole,
              )
            : requestAccountLimit(
                user,
                Number(f.get("limit")),
                String(f.get("reason")),
              ),
      modal === "limit"
        ? "Account limit request submitted to AccordAI."
        : `Invitation sent to ${f.get("email")}.`,
    );
  }
  return (
    <div className="professional-admin-page">
      <PageHeader
        title="User management"
        description={
          admin
            ? "Administrative account information and invitation status."
            : "Manage your company’s accountants and reserved seats."
        }
        actions={
          canAdd ? (
            <button
              className="btn primary"
              disabled={full || tenant?.status !== "ACTIVE"}
              title={tenant?.status !== "ACTIVE" ? "Reactivate the company first." : full ? "Account limit reached." : undefined}
              onClick={() => {
                setModal("add");
                setFailure("");
              }}
            >
              <Plus size={16} /> Add user
            </button>
          ) : canManage && (
            <>
              <button
                className="btn"
                onClick={() => {
                  setModal("limit");
                  setFailure("");
                }}
              >
                Request more accounts
              </button>
              <button className="btn" onClick={() => setRequesting(true)}>
                <UserPlus size={16} /> Request a person
              </button>
              <button
                className="btn primary"
                disabled={full}
                onClick={() => {
                  setModal("invite");
                  setFailure("");
                }}
              >
                <Plus size={16} /> Invite accountant
              </button>
            </>
          )
        }
      />
      {tenant && (
        <Panel>
          <div className="panel-body">
            <AccountUsage used={used} limit={tenant.accountLimit} />
            {full && (
              <p className="warning-text">
                ACCOUNT LIMIT REACHED · Your organisation has reached its
                approved account limit of {tenant.accountLimit}.
              </p>
            )}
          </div>
        </Panel>
      )}
      {failure && !modal && !confirm && <ErrorState message={failure} />}
      <Panel>
        <div className="filter-bar">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search name or company email…"
          />
          <Filter
            label="Statuses"
            value={status}
            onChange={setStatus}
            options={["ACTIVE", "INVITED", "DISABLED", "INVITATION_EXPIRED"]}
          />
        </div>
        {!dated && (
          <p className="today-filter-note">
            Invitation and sign-in dates are shown {tenantId ? "inside a support session." : "on a company’s page, inside a support session."}
          </p>
        )}
        <DataTable
          rows={data.users.filter(
            (u) =>
              (!status || u.status === status) &&
              `${u.name} ${u.email}`
                .toLowerCase()
                .includes(search.toLowerCase()),
          )}
          rowKey={(u) => u.id}
          columns={[
            {
              label: "Name",
              render: (u) => (
                <div className="company-cell">
                  <span className="avatar">
                    {u.name
                      .split(" ")
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join("")}
                  </span>
                  <span>
                    <strong>{u.name}</strong>
                  </span>
                </div>
              ),
            },
            { label: "Company email", render: (u) => u.email },
            {
              label: "Role",
              render: (u) => (
                <span className="role-label">
                  {u.role.replaceAll("_", " ")}
                </span>
              ),
            },
            { label: "Status", render: (u) => <Badge>{u.status}</Badge> },
            ...(dated ? [
              { label: "Invited by", render: (u: User) => inviterName(u.invitedBy, data.users) },
              { label: "Invitation date", render: (u: User) => formatDate(u.invitedAt) },
              { label: "Last login", render: (u: User) => formatDate(u.lastLogin) },
            ] : []),
            {
              label: "Actions",
              render: (u) => (
                <div className="row-actions">
                  <button className="text-link" onClick={() => setView(u)}>
                    View
                  </button>
                  {canManage && u.role === "ACCOUNTANT" && (
                    <>
                      <button className="text-link" onClick={() => { setEdit(u); setFailure(""); }}>
                        <Pencil size={13} /> Edit
                      </button>
                      {u.status === "ACTIVE" ? (
                        <button
                          className="text-link danger-text"
                          onClick={() => {
                            setConfirm({ user: u, status: "DISABLED" });
                            setFailure("");
                          }}
                        >
                          Disable
                        </button>
                      ) : u.status === "INVITED" ? (
                        <>
                          <button
                            className="text-link"
                            onClick={() =>
                              run(
                                () => resendInvitation(user, u.id),
                                "Invitation resent.",
                              )
                            }
                          >
                            Resend
                          </button>
                          <button
                            className="text-link danger-text"
                            onClick={() => {
                              setConfirm({
                                user: u,
                                status: "INVITATION_EXPIRED",
                              });
                              setFailure("");
                            }}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          className="text-link"
                          onClick={() =>
                            run(
                              () =>
                                // Reinviting issues a fresh activation link; a status change alone sends nothing.
                                u.status === "DISABLED"
                                  ? changeUserStatus(user, u.id, "ACTIVE")
                                  : resendInvitation(user, u.id),
                              "Account updated.",
                            )
                          }
                        >
                          {u.status === "DISABLED" ? "Reactivate" : "Reinvite"}
                        </button>
                      )}
                    </>
                  )}
                  {admin && u.role !== "SUPER_ADMIN" && ["INVITED", "INVITATION_EXPIRED"].includes(u.status) && (
                    <button
                      className="text-link"
                      onClick={() => run(() => resendInvitation(user, u.id), "Invitation resent.")}
                    >
                      Resend invitation
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />
      </Panel>
      {/* Tags, filters and workload belong to a company: the backend has none for a Super Admin. */}
      {!admin && <WorkflowControls user={user} />}
      {modal && (
        <Modal
          title={
            modal === "invite" ? "Invite accountant" : modal === "add" ? `Add user to ${tenant?.name ?? "company"}` : "Request more accounts"
          }
          onClose={() => setModal(undefined)}
        >
          <form className="panel-body" onSubmit={submit}>
            {failure && <ErrorState message={failure} />}
            {modal === "add" ? (
              <>
                <Field label="Full name *">
                  <input name="name" required minLength={2} />
                </Field>
                <Field label="Company email *" hint="Emails are unique across AccordAI; one person, one account.">
                  <input name="email" type="email" required />
                </Field>
                <Field label="Role *">
                  <select name="role" required defaultValue="ACCOUNTANT">
                    <option value="ACCOUNTANT">Accountant</option>
                    <option value="LOCAL_ADMIN">Company Admin</option>
                  </select>
                </Field>
                <p className="muted">
                  The company’s admin must ask for this person first, with the same email and role. Only a company’s
                  first Company Admin needs no request.
                </p>
                <div className="info-box">
                  <span>
                    A single-use activation link is emailed to the person. They choose their own password; Company
                    Admins also set up an authenticator at first sign-in.
                  </span>
                </div>
                <AccountUsage used={used} limit={tenant?.accountLimit ?? 1} />
              </>
            ) : modal === "invite" ? (
              <>
                <Field label="Full name *">
                  <input name="name" required />
                </Field>
                <Field label="Company email *">
                  <input name="email" type="email" required />
                </Field>
                <div className="info-box">
                  <Badge>ACCOUNTANT</Badge>
                  <span>
                    Company email is the login ID. No password is created by the
                    administrator.
                  </span>
                </div>
                <AccountUsage used={used} limit={tenant?.accountLimit ?? 1} />
              </>
            ) : (
              <>
                <p>Current account limit: {tenant?.accountLimit}</p>
                <Field label="Requested account limit *">
                  <input
                    name="limit"
                    required
                    type="number"
                    min={(tenant?.accountLimit ?? 0) + 1}
                    defaultValue={(tenant?.accountLimit ?? 0) + 5}
                  />
                </Field>
                <Field label="Reason *">
                  <textarea name="reason" required />
                </Field>
              </>
            )}
            <div className="modal-actions">
              <button
                className="btn"
                type="button"
                onClick={() => setModal(undefined)}
              >
                Cancel
              </button>
              <button className="btn primary" disabled={busy}>
                {modal === "limit" ? "Submit request" : "Send invitation"}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {confirm && (
        <Modal
          title={`${confirm.status === "DISABLED" ? "Disable account" : "Cancel invitation"}?`}
          onClose={() => setConfirm(undefined)}
        >
          <div className="panel-body">
            <p>
              {confirm.user.email} will lose access or their reserved
              invitation. This can be reversed from user management.
            </p>
            {failure && <ErrorState message={failure} />}
            <div className="modal-actions">
              <button className="btn" onClick={() => setConfirm(undefined)}>
                Keep account
              </button>
              <button
                className="btn danger"
                disabled={busy}
                onClick={() =>
                  run(
                    () =>
                      changeUserStatus(user, confirm.user.id, confirm.status),
                    "Account updated.",
                  )
                }
              >
                Confirm
              </button>
            </div>
          </div>
        </Modal>
      )}
      {edit && (
        <Modal title={`Edit ${edit.name}`} onClose={() => setEdit(undefined)}>
          <form className="panel-body" onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void run(
              () => updateAccountantCredentials(user, edit.id, String(form.get("name")), String(form.get("password"))),
              "Accountant profile and credentials updated.",
            );
          }}>
            {failure && <ErrorState message={failure} />}
            <Field label="Accountant name *">
              <input name="name" defaultValue={edit.name} required minLength={2} />
            </Field>
            <Field label="Company email">
              <input value={edit.email} disabled />
            </Field>
            <Field label="New password" hint="Leave blank to keep the existing password.">
              <input name="password" type="password" autoComplete="new-password" minLength={8} />
            </Field>
            <div className="modal-actions">
              <button className="btn" type="button" onClick={() => setEdit(undefined)}>Cancel</button>
              <button className="btn primary" disabled={busy}>Save accountant</button>
            </div>
          </form>
        </Modal>
      )}
      {view && (
        <Modal title={view.name} onClose={() => setView(undefined)}>
          <div className="panel-body detail-list">
            <div>
              <span>Company email</span>
              <strong>{view.email}</strong>
            </div>
            <div>
              <span>Role</span>
              <Badge>{view.role}</Badge>
            </div>
            <div>
              <span>Status</span>
              <Badge>{view.status}</Badge>
            </div>
            {dated && (
              <>
                <div>
                  <span>Invited by</span>
                  <strong>{inviterName(view.invitedBy, data.users)}</strong>
                </div>
                <div>
                  <span>Invited</span>
                  <strong>{formatDate(view.invitedAt)}</strong>
                </div>
              </>
            )}
            {view.status === "INVITED" && (
              <p className="muted">
                Waiting for them to open the emailed activation link. Use Resend to issue a new link; the old one
                stops working.
              </p>
            )}
          </div>
        </Modal>
      )}
      {requesting && <RequestPersonModal user={user} onClose={() => setRequesting(false)} />}
      {undelivered && <InvitationLinkModal invitation={undelivered} onClose={() => setUndelivered(undefined)} />}
      <Toast message={toast} />
    </div>
  );
}
