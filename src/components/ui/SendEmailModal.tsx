import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Mail, Send } from "lucide-react";
import { Button, Input } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/dialog";
import { Field } from "@/components/ui/form";
import { sendEmail } from "@/lib/email";
import { useAuth } from "@/auth/AuthProvider";

interface SendEmailModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultTo?: string;
  defaultSubject?: string;
  defaultBody?: string;
  recipientLabel?: string;
}

export function SendEmailModal({
  open,
  onOpenChange,
  defaultTo = "",
  defaultSubject = "",
  defaultBody = "",
  recipientLabel,
}: SendEmailModalProps) {
  const auth = useAuth();
  const [to, setTo] = useState(defaultTo);
  const [subject, setSubject] = useState(defaultSubject);
  const [body, setBody] = useState(defaultBody);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (open) {
      setTo(defaultTo);
      setSubject(defaultSubject);
      setBody(defaultBody);
    }
  }, [open, defaultTo, defaultSubject, defaultBody]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!to.trim() || !subject.trim() || !body.trim()) {
      toast.error("Recipient email, subject, and message are required.");
      return;
    }
    setSending(true);
    try {
      await sendEmail({
        to: to.trim(),
        subject: subject.trim(),
        body: body.trim(),
        replyTo: auth.email || undefined,
      });
      toast.success(`Email sent to ${to.trim()}`);
      onOpenChange(false);
    } catch (err) {
      toast.error((err as Error).message || "Couldn't send email");
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={recipientLabel ? `Email ${recipientLabel}` : "Send email"}
      description="Sent via Resend from your OrdinaDeck workspace."
    >
      <form onSubmit={handleSubmit} className="space-y-3 text-sm">
        <Field label="To *">
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-subtle" />
            <Input
              type="email"
              className="pl-9"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="client@company.com"
              required
            />
          </div>
        </Field>
        <Field label="Subject *">
          <Input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Order update / Invoice"
            required
          />
        </Field>
        <Field label="Message *">
          <textarea
            rows={6}
            className="w-full rounded-md border bg-surface px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write your message..."
            required
          />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" onClick={() => onOpenChange(false)} disabled={sending}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={sending}>
            {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            {sending ? "Sending…" : "Send email"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
