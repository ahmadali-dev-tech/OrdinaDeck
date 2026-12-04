export const sel = "h-9 w-full rounded-md border bg-surface px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40";
export const Field = ({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) => (
  <div className="space-y-1"><label className="text-xs font-medium text-subtle">{label}</label>{children}{error && <p className="text-xs text-danger" role="alert">{error}</p>}</div>
);
