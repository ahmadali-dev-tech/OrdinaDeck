import { ctl, ctlArea, ctlSelect } from "@/components/ui/primitives";
/** Shared control classes — every form uses these so inputs, selects and textareas stay identical. */
export const inp = ctl;
export const sel = ctlSelect;
export const ta = ctlArea;
export const Field = ({ label, error, children, className }: { label: string; error?: string; children: React.ReactNode; className?: string }) => (
  <div className={`space-y-1.5 ${className ?? ""}`}><label className="block text-xs font-medium text-subtle">{label}</label>{children}{error && <p className="text-xs text-danger" role="alert">{error}</p>}</div>
);
