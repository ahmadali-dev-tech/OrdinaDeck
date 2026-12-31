import { useState } from "react";
import { toast } from "sonner";
import { Check, Copy, Mail, Shield, Trash2, UserPlus, UsersRound } from "lucide-react";
import { Badge, Button, Card, EmptyState, Input } from "@/components/ui/primitives";
import { ConfirmModal, Modal, modalActions } from "@/components/ui/dialog";
import { Field, sel } from "@/components/ui/form";
import { useExtras, type TeamMemberStatus, type TeamRole } from "@/lib/workspaceExtras";

const ROLE_META: Record<TeamRole, { label: string; desc: string; tone: "primary" | "success" | "warn" | "muted" }> = {
  owner: { label: "Owner", desc: "Full access, billing, settings & team", tone: "primary" },
  partner: { label: "Partner", desc: "Manage orders, leads, quotes & contracts", tone: "success" },
  assistant: { label: "Assistant", desc: "Tasks, calendar, clients & order updates", tone: "warn" },
  viewer: { label: "Viewer", desc: "Read-only access to workspace overview", tone: "muted" },
};

export default function Team() {
  const { extras, addTeamMember, updateTeamMember, removeTeamMember } = useExtras();
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; email: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [form, setForm] = useState<{ name: string; email: string; role: TeamRole }>({
    name: "",
    email: "",
    role: "assistant",
  });

  const activeCount = extras.teamMembers.filter((m) => m.status === "active").length;
  const invitedCount = extras.teamMembers.filter((m) => m.status === "invited").length;

  function invite(e: React.FormEvent) {
    e.preventDefault();
    const email = form.email.trim().toLowerCase();
    if (!email || !email.includes("@")) return toast.error("Enter a valid email address");
    if (extras.teamMembers.some((m) => m.email.toLowerCase() === email)) {
      return toast.error("This email is already in your team list");
    }
    addTeamMember({
      name: form.name.trim() || email.split("@")[0],
      email,
      role: form.role,
      status: "invited",
    });
    setForm({ name: "", email: "", role: "assistant" });
    setModalOpen(false);
    toast.success("Invite link created! Use Copy or Email to send it.");
  }

  function copyInvite(id: string, token: string) {
    const url = `${window.location.origin}/invite?token=${encodeURIComponent(token)}`;
    void navigator.clipboard?.writeText(url);
    setCopiedId(id);
    toast.success("Invite link copied!");
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-subtle">
          Invite an assistant, partner, or collaborator and assign clear workspace permissions.
        </p>
        <Button variant="primary" size="sm" onClick={() => setModalOpen(true)}>
          <UserPlus className="h-4 w-4" />Invite member
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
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
          <p className="mt-1 text-xl font-semibold text-warning">{invitedCount}</p>
        </Card>
      </div>

      <Card className="p-4">
        <div className="mb-3 flex items-center gap-2">
          <Shield className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-semibold">Role permissions</h2>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {(Object.keys(ROLE_META) as TeamRole[]).map((role) => (
            <div key={role} className="rounded-xl border border-border/70 bg-muted/25 p-3">
              <Badge tone={ROLE_META[role].tone}>{ROLE_META[role].label}</Badge>
              <p className="mt-2 text-xs text-subtle">{ROLE_META[role].desc}</p>
            </div>
          ))}
        </div>
      </Card>

      {extras.teamMembers.length === 0 ? (
        <Card>
          <EmptyState
            icon={UsersRound}
            title="No team members yet"
            hint="Invite an assistant or partner to collaborate on orders, leads, and client delivery."
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="border-b bg-muted/30 text-xs uppercase tracking-wider text-subtle">
                <tr>
                  <th className="px-4 py-3 font-semibold">Member</th>
                  <th className="px-4 py-3 font-semibold">Role</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Invited</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {extras.teamMembers.map((m) => (
                  <tr key={m.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-fg">{m.name}</p>
                      <p className="flex items-center gap-1 text-xs text-subtle">
                        <Mail className="h-3 w-3" />{m.email}
                      </p>
                    </td>
                    <td className="px-4 py-3">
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
                    </td>
                    <td className="px-4 py-3">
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

                    </td>
                    <td className="px-4 py-3 text-xs text-subtle">
                      {new Date(m.invitedAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3">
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
                          href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(m.email)}&su=${encodeURIComponent("You're invited to join my OrdinaDeck workspace")}&body=${encodeURIComponent(`Hi ${m.name || ""},\n\nYou've been invited to join my OrdinaDeck workspace as ${ROLE_META[m.role].label}.\n\nAccept your invite here:\n${window.location.origin}/invite?token=${encodeURIComponent(m.inviteToken)}`)}`}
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={modalOpen} onOpenChange={setModalOpen} title="Invite team member" description="Assign a role for your assistant, partner, or viewer.">
        <form onSubmit={invite} className="space-y-4">
          <Field label="Name">
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Ayesha Khan"
            />
          </Field>
          <Field label="Email address *">
            <Input
              required
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="partner@studio.com"
            />
          </Field>
          <Field label="Role">
            <select
              className={sel}
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value as TeamRole })}
            >
              <option value="partner">Partner — manage orders, leads, quotes & contracts</option>
              <option value="assistant">Assistant — tasks, calendar & client comms</option>
              <option value="viewer">Viewer — read-only overview</option>
            </select>
          </Field>
          <div className={modalActions}>
            <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" size="sm"><UserPlus className="h-4 w-4" />Create invite</Button>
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
