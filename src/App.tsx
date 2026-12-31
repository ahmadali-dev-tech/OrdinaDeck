import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { StoreProvider, useStore } from "@/store/store";
import { AuthProvider, useAuth } from "@/auth/AuthProvider";
import { ExtrasProvider } from "@/lib/workspaceExtras";
import { BrandLoader } from "@/components/brand/BrandLoader";
import { Button } from "@/components/ui/primitives";
import Auth from "@/pages/Auth";

const Dashboard = lazy(() => import("@/pages/Dashboard"));
const Settings = lazy(() => import("@/pages/Settings"));
const Orders = lazy(() => import("@/pages/Orders"));
const Leads = lazy(() => import("@/pages/Leads"));
const Quotes = lazy(() => import("@/pages/Quotes"));
const Contracts = lazy(() => import("@/pages/Contracts"));
const Reviews = lazy(() => import("@/pages/Reviews"));
const Portfolio = lazy(() => import("@/pages/Portfolio"));
const Team = lazy(() => import("@/pages/Team"));
const Bookings = lazy(() => import("@/pages/Bookings"));
const BookPublic = lazy(() => import("@/pages/BookPublic"));
const AcceptInvite = lazy(() => import("@/pages/AcceptInvite"));
const Clients = lazy(() => import("@/pages/Clients"));
const Income = lazy(() => import("@/pages/Income"));
const Expenses = lazy(() => import("@/pages/Expenses"));
const Subscriptions = lazy(() => import("@/pages/Subscriptions"));
const Tasks = lazy(() => import("@/pages/Tasks"));
const CalendarPage = lazy(() => import("@/pages/Calendar"));
const Notes = lazy(() => import("@/pages/Notes"));
const Assistant = lazy(() => import("@/pages/Assistant"));
const SmartTools = lazy(() => import("@/pages/SmartTools"));
const Insights = lazy(() => import("@/pages/Insights"));
const Help = lazy(() => import("@/pages/Help"));
const SharedView = lazy(() => import("@/pages/SharedView"));
const NotFound = lazy(() => import("@/pages/NotFound"));

function Gate({ children }: { children: React.ReactNode }) {
  const auth = useAuth();
  const { status, initializing, error, reload } = useStore();

  // Remember an invite across sign-in / sign-up, then send the user back to it.
  const invite = new URLSearchParams(window.location.search).get("invite");
  if (invite) localStorage.setItem("ordinadeck:invite", invite);

  if (auth.enabled && auth.loading) return <BrandLoader />;
  if (auth.enabled && (auth.recovery || !auth.session)) return <Auth />;
  if (initializing || status === "loading") return <BrandLoader />;
  if (status === "error") return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-bg p-6 text-center text-sm">
      <p className="font-semibold text-fg">We couldn't load your workspace</p>
      <p className="max-w-md text-subtle">{error}</p>
      <Button onClick={reload}>Try again</Button>
    </div>
  );
  const pending = localStorage.getItem("ordinadeck:invite");
  if (auth.enabled && pending) return <Navigate to={`/invite?token=${encodeURIComponent(pending)}`} replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <StoreProvider>
        <ExtrasProvider>
          <BrowserRouter>
            <Suspense fallback={<BrandLoader />}>
              <Routes>
                <Route path="/share" element={<SharedView />} />
                <Route path="/portfolio" element={<Portfolio />} />
                <Route path="/book" element={<BookPublic />} />
                <Route path="/invite" element={<AcceptInvite />} />
                <Route path="*" element={
            <Gate>
              <Suspense fallback={<BrandLoader />}>
                <Routes>
                  <Route element={<AppShell />}>
                    <Route index element={<Dashboard />} />
                    <Route path="orders" element={<Orders />} />
                    <Route path="leads" element={<Leads />} />
                    <Route path="quotes" element={<Quotes />} />
                    <Route path="contracts" element={<Contracts />} />
                    <Route path="reviews" element={<Reviews />} />
                    <Route path="bookings" element={<Bookings />} />
                    <Route path="team" element={<Team />} />
                    <Route path="clients" element={<Clients />} />
                    <Route path="income" element={<Income />} />
                    <Route path="expenses" element={<Expenses />} />
                    <Route path="subscriptions" element={<Subscriptions />} />
                    <Route path="tasks" element={<Tasks />} />
                    <Route path="calendar" element={<CalendarPage />} />
                    <Route path="notes" element={<Notes />} />
                    <Route path="assistant" element={<Assistant />} />
                    <Route path="settings" element={<Settings />} />
                    <Route path="smart-tools" element={<SmartTools />} />
                    <Route path="insights" element={<Insights />} />
                    <Route path="help" element={<Help />} />
                    <Route path="*" element={<NotFound />} />
                  </Route>
                </Routes>
              </Suspense>
            </Gate>
                } />
              </Routes>
            </Suspense>
            <Toaster position="bottom-right" richColors closeButton />
          </BrowserRouter>
        </ExtrasProvider>
      </StoreProvider>
    </AuthProvider>
  );
}
