import { createFileRoute, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import { ReminderAlerts } from "@/components/reminder-alerts";
import { getToken, useToken } from "@/lib/auth";

export const Route = createFileRoute("/_authenticated")({
  // The session lives in this browser's storage, so signed-in pages render client-side only.
  ssr: false,
  beforeLoad: ({ location }) => {
    if (!getToken()) throw redirect({ to: "/login", search: { redirect: location.href }, replace: true });
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const token = useToken();
  const navigate = useNavigate();
  const redirected = useRef(false);

  // Session ended (signed out elsewhere or expired): go to log in once, then come back here.
  useEffect(() => {
    if (token) {
      redirected.current = false;
      return;
    }
    if (redirected.current) return;
    redirected.current = true;
    navigate({ to: "/login", search: { redirect: window.location.pathname + window.location.search }, replace: true });
  }, [token, navigate]);

  if (!token) return null;
  return (
    <div className="pb-20 md:pb-0">
      <ReminderAlerts />
      <Outlet />
    </div>
  );
}
