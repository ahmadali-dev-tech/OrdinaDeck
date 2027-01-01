import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { CalendarCheck2, CheckCircle2, Clock, ExternalLink, Kanban, Link2, Trash2, XCircle } from "lucide-react";
import { Badge, Button, Card, Checkbox, EmptyState, Input } from "@/components/ui/primitives";
import { ConfirmModal } from "@/components/ui/dialog";
import { Field, sel } from "@/components/ui/form";
import { useAuth } from "@/auth/AuthProvider";
import { useExtras, type BookingStatus } from "@/lib/workspaceExtras";

const DAYS = [
  { id: 1, label: "Mon" },
  { id: 2, label: "Tue" },
  { id: 3, label: "Wed" },
  { id: 4, label: "Thu" },
  { id: 5, label: "Fri" },
  { id: 6, label: "Sat" },
  { id: 0, label: "Sun" },
];

const STATUS_TONE: Record<BookingStatus, "warn" | "success" | "primary" | "muted"> = {
  pending: "warn",
  confirmed: "success",
  completed: "primary",
  cancelled: "muted",
};

export default function Bookings() {
  const { userId } = useAuth();
  const { extras, setBookingSettings, addBooking, updateBooking, removeBooking, addLead } = useExtras();
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; client: string } | null>(null);

  const bs = extras.bookingSettings;
  const bookingPath = userId ? `/book?u=${encodeURIComponent(userId)}` : "/book";

  const pendingCount = extras.bookings.filter((b) => b.status === "pending").length;
  const confirmedCount = extras.bookings.filter((b) => b.status === "confirmed").length;

  const copyLink = () => {
    const url = `${window.location.origin}${bookingPath}`;
    void navigator.clipboard?.writeText(url);
    toast.success("Public booking link copied!");
  };

  const toggleDay = (dayId: number) => {
    const has = bs.workingDays.includes(dayId);
    const next = has ? bs.workingDays.filter((d) => d !== dayId) : [...bs.workingDays, dayId];
    if (next.length === 0) return toast.error("Keep at least one working day enabled");
    setBookingSettings({ workingDays: next });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-subtle">
          Share your Slotly-style public booking link so clients can book calls or project kickoff slots directly.
        </p>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
          <Button size="sm" className="w-full sm:w-auto" onClick={copyLink}>
            <Link2 className="h-4 w-4 text-primary" />Copy booking URL
          </Button>
          <Link to={bookingPath} target="_blank" rel="noreferrer">
            <Button size="sm" variant="primary">
              <ExternalLink className="h-4 w-4" />Open booking page
            </Button>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-subtle">Pending requests</p>
          <p className="mt-1 text-xl font-semibold text-warning">{pendingCount}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-subtle">Confirmed calls</p>
          <p className="mt-1 text-xl font-semibold text-success">{confirmedCount}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-subtle">Total bookings</p>
          <p className="mt-1 text-xl font-semibold">{extras.bookings.length}</p>
        </Card>
      </div>

      <Card className="space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold">Public booking page settings</p>
          <Checkbox
            label="Accepting bookings"
            checked={bs.enabled}
            onChange={(e) => setBookingSettings({ enabled: e.target.checked })}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Headline">
            <Input
              value={bs.headline}
              onChange={(e) => setBookingSettings({ headline: e.target.value })}
            />
          </Field>
          <Field label="Meeting link / location note">
            <Input
              value={bs.meetingLocation}
              onChange={(e) => setBookingSettings({ meetingLocation: e.target.value })}
              placeholder="Google Meet / Zoom link note"
            />
          </Field>
        </div>
        <Field label="Short description">
          <Input
            value={bs.bio}
            onChange={(e) => setBookingSettings({ bio: e.target.value })}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Call duration">
            <select
              className={sel}
              value={String(bs.durationMin)}
              onChange={(e) => setBookingSettings({ durationMin: Number(e.target.value) as 15 | 30 | 45 | 60 })}
            >
              <option value="15">15 minutes</option>
              <option value="30">30 minutes</option>
              <option value="45">45 minutes</option>
              <option value="60">60 minutes</option>
            </select>
          </Field>
          <Field label="Start hour (24h)">
            <select
              className={sel}
              value={String(bs.startHour)}
              onChange={(e) => setBookingSettings({ startHour: Number(e.target.value) })}
            >
              {Array.from({ length: 18 }, (_, i) => i + 5).map((h) => (
                <option key={h} value={String(h)}>{String(h).padStart(2, "0")}:00</option>
              ))}
            </select>
          </Field>
          <Field label="End hour (24h)">
            <select
              className={sel}
              value={String(bs.endHour)}
              onChange={(e) => setBookingSettings({ endHour: Math.max(bs.startHour + 1, Number(e.target.value)) })}
            >
              {Array.from({ length: 18 }, (_, i) => i + 6).map((h) => (
                <option key={h} value={String(h)}>{String(h).padStart(2, "0")}:00</option>
              ))}
            </select>
          </Field>
          <Field label="Timezone">
            <Input
              value={bs.timezone}
              onChange={(e) => setBookingSettings({ timezone: e.target.value })}
              placeholder="Asia/Karachi or UTC"
            />
          </Field>
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold text-subtle">Working days</p>
          <div className="flex flex-wrap gap-2">
            {DAYS.map((d) => {
              const active = bs.workingDays.includes(d.id);
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => toggleDay(d.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    active ? "border-primary bg-primary-soft text-primary" : "border-border bg-surface text-subtle hover:bg-muted/40"
                  }`}
                >
                  {d.label}
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      {extras.bookings.length === 0 ? (
        <Card>
          <EmptyState
            icon={CalendarCheck2}
            title="No bookings yet"
            hint="Share your public booking URL with clients so they can pick a call or project kickoff slot."
          />
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {extras.bookings.map((b) => (
            <Card key={b.id} className="flex flex-col justify-between gap-3 p-4">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">{b.clientName}</p>
                    <p className="text-xs text-subtle">
                      {[b.company, b.clientEmail].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <Badge tone={STATUS_TONE[b.status]}>{b.status}</Badge>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-fg">
                  <span className="inline-flex items-center gap-1 rounded-md bg-muted/40 px-2 py-1 font-medium">
                    <Clock className="h-3.5 w-3.5 text-primary" />
                    {b.slotDate} · {b.slotTime} ({b.durationMin}m)
                  </span>
                  <span className="text-subtle">{b.bookingType}</span>
                </div>
                {b.notes && <p className="text-xs leading-relaxed text-subtle">{b.notes}</p>}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-border/60 pt-2.5">
                <div className="flex flex-wrap items-center gap-1">
                  {b.status === "pending" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs text-success"
                      onClick={() => {
                        updateBooking(b.id, { status: "confirmed" });
                        toast.success("Booking confirmed");
                      }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />Confirm
                    </Button>
                  )}
                  {b.status === "confirmed" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs text-primary"
                      onClick={() => {
                        updateBooking(b.id, { status: "completed" });
                        toast.success("Marked completed");
                      }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />Complete
                    </Button>
                  )}
                  {(b.status === "pending" || b.status === "confirmed") && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs text-subtle"
                      onClick={() => {
                        updateBooking(b.id, { status: "cancelled" });
                        toast.info("Booking cancelled");
                      }}
                    >
                      <XCircle className="h-3.5 w-3.5" />Cancel
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs"
                    onClick={() => {
                      addLead({
                        title: `${b.bookingType} — ${b.clientName}`,
                        client: b.clientName,
                        email: b.clientEmail,
                        source: "Booking Page",
                        estimatedValue: 0,
                        currency: "USD",
                        stage: "inquiry",
                        notes: `Booked ${b.slotDate} ${b.slotTime}. ${b.notes}`.trim(),
                      });
                      toast.success("Added to Leads pipeline!");
                    }}
                  >
                    <Kanban className="h-3.5 w-3.5 text-primary" />To Lead
                  </Button>
                </div>
                <Button
                  size="iconSm"
                  variant="ghost"
                  className="text-danger"
                  aria-label="Delete booking"
                  onClick={() => setDeleteTarget({ id: b.id, client: b.clientName })}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}
        title="Delete booking?"
        description={deleteTarget ? `Delete booking from "${deleteTarget.client}"? This cannot be undone.` : "Delete this booking?"}
        confirmLabel="Delete booking"
        onConfirm={() => {
          if (!deleteTarget) return;
          const prev = extras.bookings.find((b) => b.id === deleteTarget.id);
          removeBooking(deleteTarget.id);
          toast.success("Booking deleted", prev ? {
            action: {
              label: "Undo",
              onClick: () => addBooking({
                bookingType: prev.bookingType,
                clientName: prev.clientName,
                clientEmail: prev.clientEmail,
                company: prev.company,
                notes: prev.notes,
                slotDate: prev.slotDate,
                slotTime: prev.slotTime,
                durationMin: prev.durationMin,
                status: prev.status,
              }),
            },
          } : undefined);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
