import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Compass, Home } from 'lucide-react';
import { Button } from '../components/ui/button';

export function NotFoundPage() {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <div className="flex min-h-[70vh] items-center justify-center p-4">
      <div className="relative w-full max-w-md rounded-2xl border border-slate-800/85 bg-slate-900/75 p-8 text-center backdrop-blur-xl shadow-[0_0_60px_-15px_rgba(14,165,233,0.14)]">
        <div className="mx-auto mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-400">
          <Compass className="h-6 w-6" />
        </div>

        <div className="inline-flex items-center gap-2 rounded-full border border-slate-800 bg-slate-950/80 px-3 py-1 font-mono text-xs text-slate-300">
          <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
          HTTP 404 · ROUTE NOT FOUND
        </div>

        <h1 className="mt-4 text-xl font-semibold tracking-tight text-white">Signal Lost</h1>
        <p className="mt-2 text-xs leading-relaxed text-slate-400">
          No terminal module matches <code className="rounded bg-slate-950 px-1.5 py-0.5 font-mono text-sky-300">{location.pathname}</code>.
          Use <kbd className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">⌘K</kbd> to jump anywhere.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            onClick={() => navigate(-1)}
            className="gap-1.5 border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Go Back
          </Button>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition-colors"
          >
            <Home className="h-3.5 w-3.5" />
            Command Center
          </Link>
        </div>
      </div>
    </div>
  );
}
