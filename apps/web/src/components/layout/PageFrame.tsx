import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

export type PagePattern = 'workspace' | 'split' | 'reading';

const PATTERN_WIDTHS: Record<PagePattern, string> = {
  /** Full-bleed trading desks, option chains, tables, and live monitors */
  workspace: 'w-full max-w-[1680px] mx-auto',
  /** Two-column content + sticky right-hand summary/navigation rail */
  split: 'w-full max-w-[1440px] mx-auto',
  /** Focused single-column editorial or inspection view */
  reading: 'w-full max-w-5xl mx-auto',
};

interface PageFrameProps {
  pattern?: PagePattern;
  className?: string;
  children: ReactNode;
}

/**
 * Standardizes page width & spacing across the terminal:
 * - `workspace`: Full-width high-density desks & tables (up to 1680px)
 * - `split`: Content + LinkedIn-style sticky right rail (up to 1440px)
 * - `reading`: Focused single-column inspection/editorial view (up to 1024px)
 */
export function PageFrame({ pattern = 'workspace', className, children }: PageFrameProps) {
  return <div className={cn('space-y-6', PATTERN_WIDTHS[pattern], className)}>{children}</div>;
}

interface SplitLayoutProps {
  aside: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * Two-column split layout with a sticky right-half rail on desktop (`lg+`).
 */
export function SplitLayout({ aside, children, className }: SplitLayoutProps) {
  return (
    <div className={cn('grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] items-start', className)}>
      <div className="min-w-0 space-y-6">{children}</div>
      <aside className="lg:sticky lg:top-6 space-y-4">{aside}</aside>
    </div>
  );
}
