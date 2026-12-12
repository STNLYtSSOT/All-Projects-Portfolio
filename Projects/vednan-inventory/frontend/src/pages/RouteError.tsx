/**
 * What people see when a page is missing or a screen fails to load (for
 * example a new version was deployed while the tab was open).
 */
import { Compass, RefreshCw } from 'lucide-react';
import { isRouteErrorResponse, Link, useRouteError } from 'react-router';

function Shell({ icon, title, text, children }: { icon: React.ReactNode; title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-[60dvh] place-items-center px-6 text-center">
      <div className="max-w-md space-y-4">
        <span className="border-base-300 bg-base-200 mx-auto grid size-14 place-items-center rounded-full border">{icon}</span>
        <h1 className="font-display text-2xl font-semibold">{title}</h1>
        <p className="text-muted">{text}</p>
        <div className="flex justify-center gap-2">{children}</div>
      </div>
    </div>
  );
}

export function NotFoundInApp() {
  return (
    <Shell icon={<Compass className="size-6" strokeWidth={1.5} />} title="This page does not exist" text="The link may be old or mistyped. Everything you need is in the menu.">
      <Link to="/app" className="btn btn-neutral">
        Go to the dashboard
      </Link>
    </Shell>
  );
}

export function RouteError() {
  const err = useRouteError();
  if (isRouteErrorResponse(err) && err.status === 404) return <NotFoundInApp />;
  return (
    <Shell
      icon={<RefreshCw className="size-6" strokeWidth={1.5} />}
      title="This screen did not load"
      text="Usually the app was updated while this tab was open, or the connection dropped. Reloading fixes it. Nothing you saved is lost."
    >
      <button type="button" className="btn btn-neutral" onClick={() => window.location.reload()}>
        Reload
      </button>
      <Link to="/app" className="btn btn-ghost">
        Dashboard
      </Link>
    </Shell>
  );
}
