import { useState } from "react";
import { toast } from "sonner";
import { Briefcase, Check, CheckSquare, Copy, Globe, Lock, Mail, Shield, Trash2, UserPlus, UsersRound } from "lucide-react";
import { Badge, Button, Card, EmptyState, Input } from "@/components/ui/primitives";
import { ConfirmModal, Modal, modalActions } from "@/components/ui/dialog";
import { Field, sel, ta } from "@/components/ui/form";
import { useAuth } from "@/auth/AuthProvider";
import { useStore } from "@/store/store";
import { useExtras, type TeamMemberStatus, type TeamRole, type TeamScopeType } from "@/lib/workspaceExtras";

const ROLE_META: Record<TeamRole, { label: string; desc: string; tone: "primary" | "success" | "warn" | "muted" }> = {
  owner: { label: "Owner", desc: "Full access, billing, settings & team", tone: "primary" },
  partner: { label: "Partner", desc: "Manage orders, leads, quotes & contracts", tone: "success" },
  assistant: { label: "Assistant", desc: "Tasks, calendar, clients & order updates", tone: "warn" },
  viewer: { label: "Viewer", desc: "Read-only access to workspace overview", tone: "muted" },
};

const SCOPE_ICON: Record<TeamScopeType, React.ElementType> = {
  workspace: Globe,
  order: Briefcase,
  task: CheckSquare,
};

export default function Team() {
  const { userId } = useAuth();
  const { data } = useStore();
  const { extras, addTeamMember, updateTeamMember, removeTeamMember } = useExtras();
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; email: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [form, setForm] = useState<{
    name: string;
    emails: string;
    role: TeamRole;
    scopeType: TeamScopeType;
    scopeId: string;
  }>({
    name: "",
    emails: "",
    role: "assistant",
    scopeType: "workspace",
    scopeId: "",
  });

  const activeCount = extras.teamMembers.filter((m) => m.status === "active").length;
  const invitedCount = extras.teamMembers.filter((m) => m.status === "invited").length;

  function resolveScope(): { scopeType: TeamScopeType; scopeId?: string; scopeLabel: string } {
    if (form.scopeType === "order" && form.scopeId) {
      const ord = data.orders.find((o) => o.id === form.scopeId);
      return { scopeType: "order", scopeId: form.scopeId, scopeLabel: ord ? `Order: ${ord.title}` : "Order" };
    }
    if (form.scopeType === "task" && form.scopeId) {
      const tsk = data.tasks.find((t) => t.id === form.scopeId);
      return { scopeType: "task", scopeId: form.scopeId, scopeLabel: tsk ? `Task: ${tsk.title}` : "Task" };
    }
    return { scopeType: "workspace", scopeLabel: "Full workspace" };
  }

  function invite(e: React.FormEvent) {
    e.preventDefault();
    const rawList = form.emails
      .split(/[\s,;]+/)
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean);
    const uniqueEmails = Array.from(new Set(rawList));
    if (uniqueEmails.length === 0) return toast.error("Enter at least one email address");
    const invalid = uniqueEmails.find((em) => !em.includes("@") || !em.includes("."));
    if (invalid) return toast.error(`Invalid email address: ${invalid}`);
    if (form.scopeType !== "workspace" && !form.scopeId) {
      return toast.error(`Please select a specific ${form.scopeType}`);
    }

    const scope = resolveScope();
    let created = 0;
    let skipped = 0;
    for (const email of uniqueEmails) {
      if (extras.teamMembers.some((m) => m.email.toLowerCase() === email)) {
        skipped++;
        continue;
      }
      addTeamMember({
        name: uniqueEmails.length === 1 && form.name.trim() ? form.name.trim() : email.split("@")[0],
        email,
        role: form.role,
        status: "invited",
        scopeType: scope.scopeType,
        scopeId: scope.scopeId,
        scopeLabel: scope.scopeLabel,
      });
      created++;
    }

    if (created === 0) {
      return toast.error("All entered emails are already in your team list");
    }

    setForm({ name: "", emails: "", role: "assistant", scopeType: "workspace", scopeId: "" });
    setModalOpen(false);
    toast.success(
      `Created ${created} locked invite${created === 1 ? "" : "s"}${skipped ? ` (${skipped} skipped)` : ""}. Share via Copy or Send Gmail.`,
    );
  }

  function copyInvite(id: string, token: string) {
    const url = `${window.location.origin}/invite?token=${encodeURIComponent(token)}`;
    void navigator.clipboard?.writeText(url);
    setCopiedId(id);
    toast.success("Email-locked invite link copied!");
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-subtle">
          Invite one or multiple collaborators with email-locked links, clear roles, and specific Order/Task scope.
        </p>
        <Button variant="primary" size="sm" onClick={() => setModalOpen(true)}>
          <UserPlus className="h-4 w-4" />Invite member(s)
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-subtle">Total team members</p>
          <p className="mt-1 text-xl font-semibold">{extras.teamMembers.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-subtle">Active collaborators</p>
          <p className="mt-1 text-xl font-semibold text-success">{activeCount}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-subtle">Pending invites</p>
          <p className="mt-1 text-xl font-semibold text-warn">{invitedCount}</p>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <details className="group">
          <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 p-4 hover:bg-muted/30">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-semibold">Role permissions & security</h2>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/30 px-2.5 py-0.5 text-xs text-subtle">
              <Lock className="h-3 w-3 text-primary" />View guide
            </span>
          </summary>
          <div className="border-t border-border p-4">
            <p className="mb-3 text-xs text-subtle">Invites are locked to each email · Only Owner can edit roles.</p>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {(Object.keys(ROLE_META) as TeamRole[]).map((role) => (
                <div key={role} className="rounded-xl border border-border/70 bg-muted/25 p-3">
                  <Badge tone={ROLE_META[role].tone}>{ROLE_META[role].label}</Badge>
                  <p className="mt-2 text-xs text-subtle">{ROLE_META[role].desc}</p>
                </div>
              ))}
            </div>
          </div>
        </details>
      </Card>

      {extras.teamMembers.length === 0 ? (
        <Card>
          <EmptyState
            icon={UsersRound}
            title="No team members yet"
            hint="Invite an assistant or partner to collaborate on the full workspace, a specific order, or a task."
          />
        </Card>
      ) : (
        <>
        <div className="space-y-3 md:hidden">
          {extras.teamMembers.map((m) => {
            const isOwner = !m.ownerId || !userId || m.ownerId === userId;
            const sType: TeamScopeType = m.scopeType ?? "workspace";
            const ScopeIcon = SCOPE_ICON[sType];
            return (
              <Card key={m.id} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-fg">{m.name}</p>
                    <p className="truncate text-xs text-subtle">{m.email}</p>
                  </div>
                  <Badge tone={ROLE_META[m.role].tone}>{ROLE_META[m.role].label}</Badge>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-fg">
                  <ScopeIcon className="h-3.5 w-3.5 shrink-0 text-primary" />
                  <span className="truncate">{m.scopeLabel || "Full workspace"}</span>
                </div>
                {isOwner ? (
                  <div className="space-y-2 border-t border-border/60 pt-3">
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        className={`${sel} h-9 text-xs`}
                        value={m.role}
                        onChange={(e) => {
                          updateTeamMember(m.id, { role: e.target.value as TeamRole });
                          toast.success(`Role updated to ${ROLE_META[e.target.value as TeamRole].label}`);
                        }}
                      >
                        <option value="partner">Partner</option>
                        <option value="assistant">Assistant</option>
                        <option value="viewer">Viewer</option>
                        <option value="owner">Owner</option>
                      </select>
                      <select
                        className={`${sel} h-9 text-xs`}
                        value={m.status}
                        onChange={(e) => {
                          updateTeamMember(m.id, { status: e.target.value as TeamMemberStatus });
                          toast.success("Member status updated");
                        }}
                      >
                        <option value="invited">Invited</option>
                        <option value="active">Active</option>
                        <option value="disabled">Disabled</option>
                      </select>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="outline" className="flex-1" onClick={() => copyInvite(m.id, m.inviteToken)}>
                        {copiedId === m.id ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedId === m.id ? "Copied" : "Copy link"}
                      </Button>
                      <a
                        href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(m.email)}&su=${encodeURIComponent(`You're invited to ${m.scopeLabel || "OrdinaDeck"}`)}&body=${encodeURIComponent(`Hi ${m.name || ""},\n\nYou've been invited to join as ${ROLE_META[m.role].label} for: ${m.scopeLabel || "Full workspace"}.\n\nAccept your invite (locked to ${m.email}):\n${window.location.origin}/invite?token=${encodeURIComponent(m.inviteToken)}`)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-xs font-medium text-fg transition hover:bg-primary-soft hover:text-primary"
                      >
                        <Mail className="h-3.5 w-3.5" />Send Gmail
                      </a>
                      <Button size="iconSm" variant="ghost" className="text-danger" aria-label="Remove member" onClick={() => setDeleteTarget({ id: m.id, email: m.email })}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between border-t border-border/60 pt-2.5 text-xs text-subtle">
                    <Badge tone={m.status === "active" ? "success" : m.status === "invited" ? "warn" : "muted"}>{m.status}</Badge>
                    <span className="inline-flex items-center gap-1"><Lock className="h-3 w-3" />Owner managed</span>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
        <Card className="hidden overflow-hidden md:block">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead className="border-b bg-muted/30 text-xs uppercase tracking-wider text-subtle">
                <tr>
                  <th className="px-4 py-3 font-semibold">Member</th>
                  <th className="px-4 py-3 font-semibold">Access to</th>
                  <th className="px-4 py-3 font-semibold">Role</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {extras.teamMembers.map((m) => {
                  const isOwner = !m.ownerId || !userId || m.ownerId === userId;
                  const sType: TeamScopeType = m.scopeType ?? "workspace";
                  const ScopeIcon = SCOPE_ICON[sType];
                  return (
                    <tr key={m.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-fg">{m.name}</p>
                        <p className="flex items-center gap-1 text-xs text-subtle">
                          <Mail className="h-3 w-3" />{m.email}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex max-w-[200px] items-center gap-1.5 truncate rounded-lg border border-border/70 bg-muted/30 px-2.5 py-1 text-xs font-medium text-fg" title={m.scopeLabel || "Full workspace"}>
                          <ScopeIcon className="h-3.5 w-3.5 shrink-0 text-primary" />
                          <span className="truncate">{m.scopeLabel || "Full workspace"}</span>
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {isOwner ? (
                          <select
                            className={`${sel} h-8 w-36 text-xs`}
                            value={m.role}
                            onChange={(e) => {
                              updateTeamMember(m.id, { role: e.target.value as TeamRole });
                              toast.success(`Role updated to ${ROLE_META[e.target.value as TeamRole].label}`);
                            }}
                          >
                            <option value="partner">Partner</option>
                            <option value="assistant">Assistant</option>
                            <option value="viewer">Viewer</option>
                            <option value="owner">Owner</option>
                          </select>
                        ) : (
                          <Badge tone={ROLE_META[m.role].tone}>{ROLE_META[m.role].label}</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {isOwner ? (
                          <select
                            className={`${sel} h-8 w-32 text-xs`}
                            value={m.status}
                            onChange={(e) => {
                              updateTeamMember(m.id, { status: e.target.value as TeamMemberStatus });
                              toast.success("Member status updated");
                            }}
                          >
                            <option value="invited">Invited</option>
                            <option value="active">Active</option>
                            <option value="disabled">Disabled</option>
                          </select>
                        ) : (
                          <Badge tone={m.status === "active" ? "success" : m.status === "invited" ? "warn" : "muted"}>
                            {m.status}
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {isOwner ? (
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-8 px-2 text-xs"
                              onClick={() => copyInvite(m.id, m.inviteToken)}
                            >
                              {copiedId === m.id ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
                              {copiedId === m.id ? "Copied" : "Invite link"}
                            </Button>
                            <a
                              href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(m.email)}&su=${encodeURIComponent(`You're invited to ${m.scopeLabel || "OrdinaDeck"}`)}&body=${encodeURIComponent(`Hi ${m.name || ""},\n\nYou've been invited to join as ${ROLE_META[m.role].label} for: ${m.scopeLabel || "Full workspace"}.\n\nAccept your invite (locked to ${m.email}):\n${window.location.origin}/invite?token=${encodeURIComponent(m.inviteToken)}`)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-fg transition hover:bg-primary-soft hover:text-primary"
                            >
                              <Mail className="h-3.5 w-3.5" />Send Gmail
                            </a>
                            <Button
                              size="iconSm"
                              variant="ghost"
                              className="text-danger"
                              aria-label="Remove member"
                              onClick={() => setDeleteTarget({ id: m.id, email: m.email })}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        ) : (
                          <div className="flex justify-end">
                            <span className="inline-flex items-center gap-1 text-xs text-subtle">
                              <Lock className="h-3 w-3" />Owner managed
                            </span>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
        </>
      )}

      <Modal open={modalOpen} onOpenChange={setModalOpen} title="Invite team member(s)" description="Each invite link is locked strictly to its invited email address.">
        <form onSubmit={invite} className="space-y-4">
          <Field label="Email address(es) *">
            <textarea
              required
              rows={2}
              className={ta}
              value={form.emails}
              onChange={(e) => setForm({ ...form, emails: e.target.value })}
              placeholder={"partner@studio.com, assistant@studio.com"}
            />
            <p className="mt-1 text-[12px] text-subtle">Add one email, or separate multiple emails with commas or new lines.</p>
          </Field>
          <Field label="Name (optional, for single invite)">
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Ayesha Khan"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Role">
              <select
                className={sel}
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value as TeamRole })}
              >
                <option value="partner">Partner</option>
                <option value="assistant">Assistant</option>
                <option value="viewer">Viewer</option>
              </select>
            </Field>
            <Field label="Access scope">
              <select
                className={sel}
                value={form.scopeType}
                onChange={(e) => setForm({ ...form, scopeType: e.target.value as TeamScopeType, scopeId: "" })}
              >
                <option value="workspace">Full workspace</option>
                <option value="order">Specific order</option>
                <option value="task">Specific task</option>
              </select>
            </Field>
          </div>
          {form.scopeType === "order" && (
            <Field label="Select order *">
              <select
                className={sel}
                value={form.scopeId}
                onChange={(e) => setForm({ ...form, scopeId: e.target.value })}
              >
                <option value="">Choose an order...</option>
                {data.orders.map((o) => (
                  <option key={o.id} value={o.id}>{o.title} {o.client ? `(${o.client})` : ""}</option>
                ))}
              </select>
            </Field>
          )}
          {form.scopeType === "task" && (
            <Field label="Select task *">
              <select
                className={sel}
                value={form.scopeId}
                onChange={(e) => setForm({ ...form, scopeId: e.target.value })}
              >
                <option value="">Choose a task...</option>
                {data.tasks.map((t) => (
                  <option key={t.id} value={t.id}>{t.title}</option>
                ))}
              </select>
            </Field>
          )}
          <div className={modalActions}>
            <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" size="sm"><UserPlus className="h-4 w-4" />Create invite(s)</Button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}
        title="Remove team member?"
        description={deleteTarget ? `Remove "${deleteTarget.email}" from your workspace team? They will lose access immediately.` : "Remove this team member?"}
        confirmLabel="Remove"
        onConfirm={() => {
          if (!deleteTarget) return;
          removeTeamMember(deleteTarget.id);
          toast.success("Team member removed");
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
