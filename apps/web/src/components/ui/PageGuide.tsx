import { useState } from 'react';
import { ChevronDown, ChevronUp, HelpCircle, Lightbulb } from 'lucide-react';

interface PageGuideProps {
  /** Unique storage key per page so collapse state persists across visits */
  pageId: string;
  /** Plain-English 1-sentence explanation of what this page is for */
  summary: string;
  /** Short 1-2-3 action steps for a trader using this page */
  steps: string[];
  /** Optional quick jargon notes */
  glossary?: Array<{ term: string; meaning: string }>;
}

export function PageGuide({ pageId, summary, steps, glossary }: PageGuideProps) {
  const storageKey = `aitrader.guide.${pageId}.collapsed`;
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(storageKey) === '1';
    } catch {
      return false;
    }
  });

  function toggle() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(storageKey, next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  return (
    <div className="rounded-xl border border-sky-500/20 bg-sky-950/15 px-4 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Lightbulb className="h-4 w-4 shrink-0 text-sky-400" />
          <p className="text-xs text-slate-200 truncate">
            <span className="font-medium text-sky-300">Quick Guide:</span> {summary}
          </p>
        </div>
        <button
          type="button"
          onClick={toggle}
          className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-sky-300 hover:bg-sky-500/10"
          aria-expanded={!collapsed}
        >
          {collapsed ? 'How to use' : 'Hide guide'}
          {collapsed ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
        </button>
      </div>

      {!collapsed && (
        <div className="mt-2.5 pt-2.5 border-t border-sky-500/15 space-y-2.5">
          <div className="grid gap-2 sm:grid-cols-3">
            {steps.map((step, i) => (
              <div
                key={i}
                className="flex items-start gap-2 rounded-lg bg-slate-950/50 border border-slate-800/70 px-3 py-2 text-xs text-slate-300"
              >
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-sky-500/20 text-[10px] font-bold text-sky-300">
                  {i + 1}
                </span>
                <span className="leading-snug">{step}</span>
              </div>
            ))}
          </div>

          {glossary && glossary.length > 0 && (
            <div className="flex flex-wrap gap-2 text-[11px] text-slate-400">
              {glossary.map((g) => (
                <span
                  key={g.term}
                  className="rounded-md border border-slate-800 bg-slate-950/60 px-2 py-0.5"
                >
                  <strong className="text-slate-200">{g.term}:</strong> {g.meaning}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface InfoTipProps {
  label: string;
  text: string;
}

export function InfoTip({ label, text }: InfoTipProps) {
  return (
    <span className="relative inline-flex items-center group align-middle">
      <button
        type="button"
        aria-label={`What is ${label}?`}
        title={text}
        className="ml-1 inline-flex items-center text-slate-400 hover:text-sky-300 focus:outline-none focus:text-sky-300"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full left-1/2 z-40 mb-1.5 hidden w-56 -translate-x-1/2 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-[11px] font-normal leading-snug text-slate-200 shadow-xl group-hover:block group-focus-within:block"
      >
        {text}
      </span>
    </span>
  );
}
