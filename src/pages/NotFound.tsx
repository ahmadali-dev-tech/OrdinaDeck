import { Link, useLocation } from "react-router-dom";
import { Compass } from "lucide-react";
import { Card } from "@/components/ui/primitives";
export default function NotFound() {
  const { pathname } = useLocation();
  return (
    <Card className="mx-auto mt-10 max-w-md p-8 text-center">
      <Compass className="mx-auto h-5 w-5 text-subtle" />
      <h2 className="mt-3 text-base font-semibold">Page not found</h2>
      <p className="mt-1 break-all text-sm text-subtle">Nothing lives at {pathname}.</p>
      <Link to="/" className="mt-4 inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-fg hover:opacity-90">Back to dashboard</Link>
    </Card>
  );
}
