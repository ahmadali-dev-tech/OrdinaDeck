import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Calendar, CalendarCheck2, CheckCircle2, Clock, Download, Globe, Video } from "lucide-react";
import { BrandMark } from "@/components/brand/BrandMark";
import { Skeleton } from "@/components/ui/Skeleton";
import { Button, Card, Input } from "@/components/ui/primitives";
import { Field, ta } from "@/components/ui/form";
import { cloudEnabled, supabase } from "@/lib/supabase";

interface PublicBookingConfig {
  found: boolean;
  userId?: string;
  workspaceName: string;
  enabled: boolean;
  headline: string;
  bio: string;
  durationMin: number;
  startHour: number;
  endHour: number;
  workingDays: number[];
  timezone: string;
  meetingLocation: string;
  bookedSlots: { date: string; time: string }[];
}

const DEFAULT_CONFIG: PublicBookingConfig = {
  found: true,
  workspaceName: "OrdinaDeck Studio",
  enabled: true,
  headline: "Book a Discovery Call",
  bio: "Pick a time slot that works for you to discuss your project scope and timeline.",
  durationMin: 30,
  startHour: 10,
  endHour: 18,
  workingDays: [1, 2, 3, 4, 5],
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  meetingLocation: "Google Meet / Zoom link will be sent after confirmation",
  bookedSlots: [],
};

const BOOKING_TYPES = [
  { id: "Discovery Call", desc: "Quick intro & project fit check" },
  { id: "Project Kickoff", desc: "Walk through scope, timeline & milestones" },
  { id: "Consultation", desc: "Focused strategy or review session" },
];

function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function downloadIcs(title: string, date: string, time: string, durationMin: number, location: string) {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const start = new Date(y, m - 1, d, hh, mm);
  const end = new Date(start.getTime() + durationMin * 60000);
  const fmt = (dt: Date) => dt.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//OrdinaDeck//Booking//EN",
    "BEGIN:VEVENT",
    `DTSTART:${fmt(start)}`,
    `DTEND:${fmt(end)}`,
    `SUMMARY:${title}`,
    `LOCATION:${location}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `ordinadeck-booking-${date}.ics`;
  a.click();
}

export default function BookPublic() {
  const [config, setConfig] = useState<PublicBookingConfig>(DEFAULT_CONFIG);
  const [loading, setLoading] = useState(Boolean(cloudEnabled && supabase));
  const [bookingType, setBookingType] = useState("Discovery Call");
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedTime, setSelectedTime] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [done, setDone] = useState<{ id: string; date: string; time: string; durationMin: number } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const uid = params.get("u")?.trim() || null;

    if (!cloudEnabled || !supabase) {
      try {
        const direct = localStorage.getItem("ordinadeck:extras:v1");
        if (direct) {
          const parsed = JSON.parse(direct);
          if (parsed?.bookingSettings) {
            setConfig({
              ...DEFAULT_CONFIG,
              ...parsed.bookingSettings,
              bookedSlots: Array.isArray(parsed.bookings)
                ? parsed.bookings
                    .filter((b: { status?: string }) => b.status === "pending" || b.status === "confirmed")
                    .map((b: { slotDate: string; slotTime: string }) => ({ date: b.slotDate, time: b.slotTime }))
                : [],
            });
          }
        }
      } catch {
        // ignore
      }
      setLoading(false);
      return;
    }

    let live = true;
    void (async () => {
      try {
        const { data, error } = await supabase!.rpc(
          "get_public_booking_config",
          uid ? { p_user_id: uid } : {},
        );
        if (!live) return;
        if (!error && data) {
          const res = data as Partial<PublicBookingConfig>;
          setConfig({
            found: Boolean(res.found),
            userId: res.userId,
            workspaceName: res.workspaceName || "OrdinaDeck Studio",
            enabled: res.enabled !== false,
            headline: res.headline || DEFAULT_CONFIG.headline,
            bio: res.bio || DEFAULT_CONFIG.bio,
            durationMin: Number(res.durationMin || 30),
            startHour: typeof res.startHour === "number" ? res.startHour : 10,
            endHour: typeof res.endHour === "number" ? res.endHour : 18,
            workingDays: Array.isArray(res.workingDays) ? res.workingDays.map(Number) : [1, 2, 3, 4, 5],
            timezone: res.timezone || "UTC",
            meetingLocation: res.meetingLocation || DEFAULT_CONFIG.meetingLocation,
            bookedSlots: Array.isArray(res.bookedSlots) ? res.bookedSlots : [],
          });
        }
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => { live = false; };
  }, []);

  // Build next 14 available working dates
  const availableDates = useMemo(() => {
    const out: { value: string; weekday: string; label: string }[] = [];
    const now = new Date();
    for (let i = 0; i < 30 && out.length < 14; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
      if (config.workingDays.includes(d.getDay())) {
        out.push({
          value: toDateStr(d),
          weekday: d.toLocaleDateString(undefined, { weekday: "short" }),
          label: d.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
        });
      }
    }
    return out;
  }, [config.workingDays]);

  useEffect(() => {
    if (!selectedDate && availableDates.length > 0) {
      setSelectedDate(availableDates[0].value);
    }
  }, [availableDates, selectedDate]);

  // Build time slots for selected date
  const timeSlots = useMemo(() => {
    if (!selectedDate) return [];
    const bookedSet = new Set(
      config.bookedSlots.filter((s) => s.date === selectedDate).map((s) => s.time),
    );
    const step = Math.max(15, config.durationMin || 30);
    const startMin = config.startHour * 60;
    const endMin = config.endHour * 60;
    const list: string[] = [];
    for (let mins = startMin; mins + step <= endMin; mins += step) {
      const hh = String(Math.floor(mins / 60)).padStart(2, "0");
      const mm = String(mins % 60).padStart(2, "0");
      const val = `${hh}:${mm}`;
      if (!bookedSet.has(val)) list.push(val);
    }
    return list;
  }, [selectedDate, config]);

  async function submitBooking(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDate || !selectedTime) return toast.error("Please choose a date and time slot");
    if (!name.trim() || !email.trim().includes("@")) return toast.error("Please enter your name and valid email");
    setSubmitting(true);
    try {
      if (cloudEnabled && supabase) {
        if (!config.userId) {
          toast.error("Booking link is not configured yet.");
          return;
        }
        const { data, error } = await supabase.rpc("submit_public_booking", {
          p_user_id: config.userId,
          p_booking_type: bookingType,
          p_client_name: name.trim(),
          p_client_email: email.trim().toLowerCase(),
          p_company: company.trim() || null,
          p_notes: notes.trim(),
          p_slot_date: selectedDate,
          p_slot_time: selectedTime,
        });
        const res = data as { ok?: boolean; id?: string; durationMin?: number; slotTaken?: boolean; error?: string } | null;
        if (error || !res?.ok) {
          if (res?.slotTaken) {
            setConfig((c) => ({ ...c, bookedSlots: [...c.bookedSlots, { date: selectedDate, time: selectedTime }] }));
            setSelectedTime("");
          }
          toast.error(res?.error || error?.message || "Could not complete booking.");
          return;
        }
        setDone({
          id: res.id || `BK-${Date.now()}`,
          date: selectedDate,
          time: selectedTime,
          durationMin: res.durationMin || config.durationMin,
        });
      } else {
        const id = `bk-${Date.now()}`;
        const entry = {
          id,
          bookingType,
          clientName: name.trim(),
          clientEmail: email.trim().toLowerCase(),
          company: company.trim() || undefined,
          notes: notes.trim(),
          slotDate: selectedDate,
          slotTime: selectedTime,
          durationMin: config.durationMin,
          status: "pending",
          createdAt: new Date().toISOString(),
        };
        try {
          const raw = JSON.parse(localStorage.getItem("ordinadeck:extras:v1") || "{}");
          raw.bookings = Array.isArray(raw.bookings) ? [entry, ...raw.bookings] : [entry];
          localStorage.setItem("ordinadeck:extras:v1", JSON.stringify(raw));
        } catch {
          // ignore
        }
        setDone({ id, date: selectedDate, time: selectedTime, durationMin: config.durationMin });
      }
      toast.success("Booking requested!");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-bg px-4 py-10 text-fg sm:py-16">
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="space-y-3 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-surface shadow-sm">
            <BrandMark className="h-8 w-8" />
          </div>
          <p className="text-xs font-bold uppercase tracking-[.18em] text-primary">{config.workspaceName}</p>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{config.headline}</h1>
          <p className="mx-auto max-w-xl text-sm text-subtle">{config.bio}</p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1 text-xs text-subtle">
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-3 py-1">
              <Clock className="h-3.5 w-3.5 text-primary" />{config.durationMin} min
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-3 py-1">
              <Globe className="h-3.5 w-3.5 text-primary" />{config.timezone}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-3 py-1">
              <Video className="h-3.5 w-3.5 text-primary" />{config.meetingLocation}
            </span>
          </div>
        </header>

        {loading ? (
          <div className="grid min-h-[420px] gap-4 lg:grid-cols-5" aria-label="Loading available slots">
            <Card className="space-y-5 p-5 lg:col-span-3">
              <div className="grid gap-2 sm:grid-cols-3">
                {[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full" />)}
              </div>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-7">
                {[0, 1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} className="h-14 w-full" />)}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <Skeleton key={i} className="h-11 w-full" />)}
              </div>
            </Card>
            <Card className="space-y-4 p-5 lg:col-span-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-10 w-full" />
            </Card>
          </div>
        ) : !config.enabled ? (
          <Card className="p-10 text-center text-sm text-subtle">
            This booking page is currently paused. Please check back later.
          </Card>
        ) : done ? (
          <Card className="mx-auto max-w-lg space-y-4 p-8 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success/15 text-success">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <h2 className="text-xl font-bold">You’re booked!</h2>
            <p className="text-sm text-subtle">
              Your <strong className="text-fg">{bookingType}</strong> request has been sent to {config.workspaceName}.
            </p>
            <div className="rounded-xl border border-border bg-muted/30 p-4 text-sm space-y-1">
              <p className="font-semibold">{done.date} at {done.time} ({done.durationMin} min)</p>
              <p className="text-xs text-subtle">{config.meetingLocation}</p>
              <p className="text-[12px] text-subtle">Ref: {done.id.slice(0, 8).toUpperCase()}</p>
            </div>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              <Button
                variant="primary"
                size="sm"
                onClick={() => downloadIcs(`${bookingType} — ${config.workspaceName}`, done.date, done.time, done.durationMin, config.meetingLocation)}
              >
                <Download className="h-4 w-4" />Add to Calendar (.ics)
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setDone(null);
                  setSelectedTime("");
                  setNotes("");
                  setStep(1);
                }}
              >
                Book another slot
              </Button>
            </div>
          </Card>
        ) : (
          <form onSubmit={submitBooking} className="space-y-4">
            <div className="flex items-center gap-2 rounded-xl border border-border bg-surface p-1.5 lg:hidden" role="tablist" aria-label="Booking steps">
              {([1, 2, 3] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  role="tab"
                  aria-selected={step === n}
                  disabled={n === 3 && !selectedTime}
                  onClick={() => setStep(n)}
                  className={`flex-1 rounded-lg px-2 py-2 text-xs font-semibold transition ${
                    step === n ? "bg-primary text-primary-fg" : "text-subtle hover:bg-muted disabled:opacity-40"
                  }`}
                >
                  {n === 1 ? "1. Session" : n === 2 ? "2. Time" : "3. Details"}
                </button>
              ))}
            </div>
            <div className="grid gap-4 lg:grid-cols-5">
            <Card className={`space-y-5 p-5 lg:col-span-3 ${step === 3 ? "hidden lg:block" : "block"}`}>
              <div className={step === 1 ? "block" : "hidden lg:block"}>
                <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-subtle">
                  <CalendarCheck2 className="h-3.5 w-3.5 text-primary" />1. Select session type
                </p>
                <div className="grid gap-2 sm:grid-cols-3">
                  {BOOKING_TYPES.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setBookingType(t.id)}
                      className={`rounded-xl border p-3 text-left transition ${
                        bookingType === t.id
                          ? "border-primary bg-primary-soft/60"
                          : "border-border bg-surface hover:bg-muted/30"
                      }`}
                    >
                      <p className="text-xs font-semibold text-fg">{t.id}</p>
                      <p className="mt-0.5 text-[12px] text-subtle">{t.desc}</p>
                    </button>
                  ))}
                </div>
                <Button type="button" variant="primary" className="mt-4 w-full lg:hidden" onClick={() => setStep(2)}>
                  Continue to date & time
                </Button>
              </div>

              <div className={step === 2 ? "block" : "hidden lg:block"}>
                <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-subtle">
                  <Calendar className="h-3.5 w-3.5 text-primary" />2. Pick a date
                </p>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-7">
                  {availableDates.map((d) => (
                    <button
                      key={d.value}
                      type="button"
                      onClick={() => { setSelectedDate(d.value); setSelectedTime(""); }}
                      className={`rounded-xl border px-2 py-2.5 text-center transition ${
                        selectedDate === d.value
                          ? "border-primary bg-primary text-primary-fg shadow-sm"
                          : "border-border bg-surface hover:bg-muted/30"
                      }`}
                    >
                      <p className="text-[12px] uppercase opacity-80">{d.weekday}</p>
                      <p className="text-xs font-bold">{d.label}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className={step === 2 ? "block" : "hidden lg:block"}>
                <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-subtle">
                  <Clock className="h-3.5 w-3.5 text-primary" />3. Pick a time slot ({config.timezone})
                </p>
                {timeSlots.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-subtle">
                    No free slots left on this date. Please pick another day.
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                    {timeSlots.map((slot) => (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setSelectedTime(slot)}
                        className={`min-h-[44px] rounded-lg border px-2 py-2 text-xs font-semibold transition ${
                          selectedTime === slot
                            ? "border-primary bg-primary-soft text-primary"
                            : "border-border bg-surface hover:bg-muted/30"
                        }`}
                      >
                        {slot}
                      </button>
                    ))}
                  </div>
                )}
                <div className="mt-4 flex gap-2 lg:hidden">
                  <Button type="button" variant="outline" className="flex-1" onClick={() => setStep(1)}>Back</Button>
                  <Button type="button" variant="primary" className="flex-1" disabled={!selectedTime} onClick={() => setStep(3)}>
                    {selectedTime ? "Continue" : "Pick a time"}
                  </Button>
                </div>
              </div>
            </Card>

            <Card className={`space-y-4 p-5 lg:col-span-2 ${step === 3 ? "block" : "hidden lg:block"}`}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-subtle">4. Your details</p>
                <button type="button" className="text-xs font-medium text-primary hover:underline lg:hidden" onClick={() => setStep(2)}>
                  Change slot
                </button>
              </div>
              <Field label="Full name *">
                <Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Sara Ahmed" />
              </Field>
              <Field label="Email address *">
                <Input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
              </Field>
              <Field label="Company (optional)">
                <Input value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Optional" />
              </Field>
              <Field label="What would you like to discuss?">
                <textarea className={ta} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Share a quick project overview..." />
              </Field>
              <Button type="submit" variant="primary" className="w-full" disabled={submitting || !selectedTime}>
                {submitting ? "Booking..." : selectedTime ? `Confirm ${selectedTime}` : "Select a time slot"}
              </Button>
            </Card>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
