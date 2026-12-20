# UI/UX Review & Improvement Plan (`apps/web`)

> **Date:** 2026-12-17 | **Baseline:** `main` @ `616b4e7` (2026-11-30)
> **Reviewer role:** Senior product designer + frontend architect
> **Evidence:** direct read of `App.tsx`, `AppShell`, `Header`, `Sidebar`, `PageFrame`, all 17 pages, `index.css`,
> `tailwind.config.js`, `vite.config.ts`, and the built bundle in `apps/web/dist`.
> **Benchmarks compared:** Hyperliquid, Binance / Groww, TradingView, Linear, Raycast.

---

## 1. What exists today (inventory)

| Area | Current state |
|---|---|
| Stack | React 18 + Vite + Tailwind (plain config) + Radix primitives + TanStack Query + lightweight-charts + Three.js + Zustand (declared) |
| Layout | `AppShell` = sidebar card + header card + scrollable main. `PageFrame` offers `workspace` (1680px) / `split` (1440px) / `reading` (1024px) |
| Navigation | Grouped sidebar (Desk / Strategy & Lab / Execution & Risk), collapsible to icon rail with tooltips, mobile drawer, `Cmd/Ctrl+K` command palette |
| Pages | Dashboard, Market Pulse, Bot Control, Option Chain, Strategy Builder, Backtests, Trade Auditor (+ `:id`), Paper Desk, Live Desk, Audit Trail, Academy (7 sections), Profile & Devices, Settings (3 sections), Login, Forgot/Reset password, 404 |
| Design language | Dark slate glassmorphism cards, emerald = success, rose = danger, amber = paper/caution, sky = info/links, mono font for numbers |
| Feedback states | Skeleton loaders per page, `QueryErrorState` with retry, toasts, empty states on most cards, `fetchJson` unified error handling |
| Auth UX | Identifier-first login with automatic biometric trigger (conditional WebAuthn), post-login passkey enrollment prompt, 2FA step-up modal on live enable |
| Bundle | 1,375 KB assets total; largest chunk `QuantFieldCanvas` 521 KB, `TradeAuditorPage` 182 KB, `vendor-react` 151 KB, `vendor-ui` 135 KB, CSS 46 KB |

The foundation is genuinely good: consistent card grammar, optimistic skeletons, error boundaries at the
query level, accessibility labels on icon buttons, and a real command palette. The gaps below are mostly
about **density, discoverability, and operational trust signals** rather than broken fundamentals.

---

## 2. Scorecard vs. industry leaders

| Dimension | Rating | Notes vs benchmark |
|---|---|---|
| Visual identity | 8/10 | Cohesive dark terminal look. Hyperliquid is flatter and more chart-first; this app is card-first (more Linear-like). Good, but the Three.js backdrop is decorative where Hyperliquid puts the chart in that space. |
| Information architecture | 7/10 | Logical grouping and sub-navs. Missing a dedicated Positions/Orders blotter; holdings are buried inside Live Desk. |
| Data density | 6/10 | Cards are padded generously; a trading desk benefits from tighter rows and a compact mode. Binance/Hyperliquid show 2-3x more numbers per screen. |
| Charts | 5/10 | `TradeCandlestickChart` uses lightweight-charts (good), but `EquityAreaChart` is a hand-rolled SVG with `preserveAspectRatio="none"` (distorts strokes) and no axis labels, tooltip crosshair, or responsive width. |
| Latency perception | 6/10 | 5-10s polling on Bot Control / positions / orders plus WS for ticks. No flash-on-update or timestamp "as of" labels, so users cannot tell fresh from stale. |
| Motion & accessibility | 6/10 | `prefers-reduced-motion` handled only in `QuantFieldCanvas`. No focus-visible ring system documented, animations elsewhere are not guarded. |
| Mobile | 6/10 | Responsive grids and drawer work; dense tables rely on horizontal scroll; no bottom nav for the most-used pages. |
| Onboarding | 7/10 | Academy is a strong differentiator (rare in trading UIs). The empty dashboard does not yet point users into it contextually. |
| Trust & safety UX | 8/10 | Live gating, 2FA modal, DEMO badge, engine circuit breaker banner, kill switch confirmation. Among the best parts of the product. |
| Performance | 7/10 | Code-split per page; 521 KB Three.js chunk dominates. Fonts are declared as Inter/JetBrains Mono but never loaded (no link/preconnect), so the system font renders instead. |

---

## 3. Findings (ordered by impact)

### P1: High impact

1. **No positions/orders blotter as a first-class page.** Hyperliquid, Binance and Groww all centre the screen on an open-orders + positions table with inline cancel/close. Here open positions live inside Dashboard cards, Paper Desk, Live Desk, and Trade Auditor separately. Recommend a `/desk` page: tabs `Positions · Orders · Fills · Holdings`, filterable by paper/live, with inline close/cancel, sharing one table component.
2. **Staleness is invisible.** Pollers run at 5/10/30s but no card shows "updated 4s ago" or flashes on change. Add a small `AsOf` timestamp in card headers and a 300ms background flash on changed numeric cells (guarded by reduced-motion).
3. **Equity chart quality.** Replace `EquityAreaChart` with lightweight-charts area series (already a dependency) or Recharts: real axes, crosshair tooltip, responsive width, no stroke distortion from `preserveAspectRatio="none"`.
4. **Latent font mismatch.** `tailwind.config.js` declares Inter + JetBrains Mono but nothing loads them. Either self-host the two fonts (woff2 in `public/`) or switch the stack to the system font deliberately. Number tabularity matters for a trading app, so self-hosting JetBrains Mono is recommended.
5. **Three.js chunk is half the bundle.** `QuantFieldCanvas` (521 KB) is lazy but still loaded on login and initial loader, i.e. before the user ever needs it. Gate it behind an `IntersectionObserver` / idle callback and a "show ambient graphics" preference (default off on low-end devices via `hardwareConcurrency`/`matchMedia` heuristics), or replace the login backdrop with a lighter CSS-only quant grid.

### P2: Medium impact

6. **Density mode.** Add a `compact` variant to `Card`/`Table` (smaller padding, 28px rows) toggled in settings, persisted. Trading screens benefit more than any other product type.
7. **Option chain depth.** The chain shows OI/IV/Delta/PCR but no strike-centred view, no max-pain, no ATM zoom, and no click-through to a contract card (premium, lot, margin required). Groww/Binance chains highlight ATM and let you tap a strike to trade. Add an ATM highlight row, sticky header, and a right-side contract drawer.
7b. **Command palette lacks actions.** `CommandPalette` only navigates pages. Raycast/Linear-class palettes also run actions: "Start paper bot", "Emergency stop", "Square off all", "Toggle compact mode". Wire 5-10 actions with confirmation for destructive ones.
8. **Table accessibility.** `Table` scrolls horizontally but rows are not keyboard-focusable and there is no sortable header affordance. Add `tabIndex` rows, `aria-sort`, and an optional sortable column API.
9. **Live/paper mode switch is Dashboard-only.** The PAPER/LIVE toggle in `DashboardPage` does not reflect on other pages. Lift it into a global context (persist in Zustand/localStorage) so Paper Desk, Live Desk, and Analytics share one mode.
10. **Toast collisions.** Market alert banner (`MarketAlertToastBanner`) and the Radix toast layer can overlap on small screens. Stack them in one portal with priority (market alerts above toasts) and cap visible toasts at 3.
11. **Settings page is 874 lines in one file.** It is functionally split by section but structurally monolithic. Extract `BrokersSection`, `RiskSection`, `SecuritySection` components; this also enables the sticky right rail to show per-section status (connected/disconnected, limits).
12. **Sidebar shows children only when expanded.** In collapsed rail mode, sub-pages are unreachable (tooltip shows the parent only). Add a hover flyout with children, or fall back to palette.

### P3: Polish

13. **Empty-state guidance.** Dashboard empty state says "No open positions" but does not offer the next action ("Start a paper session" button, "Read the Academy lesson on entries"). Every empty state should carry one primary action.
14. **Number formatting consistency.** Mix of `toLocaleString('en-IN')`, `toFixed(2)` and raw strings. Centralise `formatINR`, `formatPct`, `formatSignedPnl` helpers in `lib/format.ts` and use everywhere.
15. **Colour semantics.** Amber means both "paper mode" and "warning" and "engine lagging". Reserve amber for warnings; use a distinct colour (violet) for paper mode.
16. **Skip link & landmarks.** Add a "Skip to content" link, `<nav aria-label="Primary">`, `<main>` is already present; add `aria-current="page"` on active sidebar links.
17. **Reduced motion global.** Guard the skeleton shimmer, pulse badges (DEMO, engine offline) and Three.js with a single `usePrefersReducedMotion` hook.
18. **Focus rings.** Establish a `focus-visible:ring-2 ring-sky-400/60 ring-offset-2 ring-offset-slate-950` baseline in the button/input primitives.
19. **Mobile quick actions.** On `<lg` screens the kill switch and mode are buried. Add a sticky bottom action bar on the desks with `Square off` and `Stop bot`.
20. **Page titles and metadata.** Header `getPageTitle` only matches top-level NAV items; sub-pages (`/academy/greeks`, `/settings/risk`) show the parent label. Also set `document.title` per route.

---

## 4. Page-by-page content and flow map

Legend: **Purpose** · **Primary content** · **Flow in** · **Flow out** · **Improve**

### 4.1 Dashboard `/`
- **Purpose:** command centre; portfolio + market context at a glance.
- **Content:** mode toggle (PAPER/LIVE), `PortfolioBar` (capital, day P&L, win rate, PF), market brief card, `MarketRegimeCard`, market session clocks, open positions table, portfolio analytics grid (expectancy, max DD, avg win/loss, payoff, R), signal feed, watchlist.
- **Flow in:** login redirect; `Cmd+K`; sidebar.
- **Flow out:** `Strategy Builder`, `Paper/Live Desk`, `Trade Auditor`, `/pulse` brief link.
- **Improve:** add "updated Xs ago" per card; put positions above the brief on live mode; add a one-click "Start paper session" empty state.

### 4.2 Market Pulse & AI `/pulse`
- **Purpose:** news, regime, scanner, Kronos forecast cone.
- **Content:** AI brief, news feed with symbol/sentiment filters, watchlist-only toggle, scanner card (penny/smallcap/new listings), forecast cone.
- **Flow out:** watchlist pins; strategy builder.
- **Improve:** filter chips are selects on mobile; convert to scrollable chips; add "pin symbol" inline from news cards.

### 4.3 Bot Control `/bot`
- **Purpose:** engine health, sessions, start/stop bot, kill switch.
- **Content:** engine health (5s poll), engine state list, strategy selector, Start/Stop paper, emergency stop.
- **Flow out:** paper desk for results.
- **Improve:** add last-command timeline (queued -> acked -> executed) so "command queued" is not a dead end; disable Start when market closed with an explicit reason; surface engine `hostId` and heartbeat age.

### 4.4 Option Chain `/option-chain`
- **Purpose:** OI/IV/Delta/PCR by strike.
- **Content:** underlying + expiry (Tuesday IST default) selectors, chain table, PCR summary.
- **Improve:** ATM highlight, sticky header, contract drawer with premium/lot/margin, zero-selection empty state when Upstox token absent.

### 4.5 Strategy Builder `/strategy/builder`
- **Purpose:** create/edit strategy configs.
- **Flow out:** backtest, bot start.
- **Improve:** live preview panel (signal markers on a sample chart) and a "validate with 30-day backtest" quick action before saving.

### 4.6 Backtests `/backtest`
- **Purpose:** run list, equity curve, trades, walk-forward card.
- **Improve:** run-comparison table (select 2-3 runs, overlay equity), "re-run with cost model X", and job status states (queued/running/done/failed) with retry.

### 4.7 Trade Auditor `/trade-auditor` and `/:id`
- **Purpose:** trade-by-trade candle inspection, context panel, journal, adjacent navigation.
- **Improve:** keyboard shortcuts (`j/k` next/prev trade, `1/2` switch paper/live), and link positions on the Dashboard straight to their auditor view.

### 4.8 Paper Desk `/paper-trading`
- **Purpose:** manual paper orders, positions, history, reset.
- **Improve:** one-click "close all", per-leg cost preview before submit, and a realised-P&L sparkline.

### 4.9 Live Desk `/live-trading`
- **Purpose:** gates checklist, 2FA enable, orders/positions, Groww margins/holdings/positions.
- **Flow:** gates -> enable modal (TOTP) -> live sessions -> emergency stop (confirm dialog).
- **Improve:** a persistent "LIVE" ribbon while enabled (currently only in-page), auto-lock countdown after inactivity, and per-gate "how to fix" links (e.g. "connect Groww -> /settings/brokers").

### 4.10 Audit Trail `/audit-logs`
- **Improve:** filters (actor, entity, action, date range), export CSV, and a diff view for strategy changes.

### 4.11 Academy `/academy/:section`
- **Purpose:** 7-module handbook, progress persisted in DB.
- **Improve:** add "next lesson" CTA at module end, deep-link from other pages' help tooltips, and an estimated read time per module.

### 4.12 Profile & Devices `/profile`
- **Improve:** device list should show last-seen and revoke buttons inline; show passkey method labels (Face ID / Windows Hello).

### 4.13 Settings `/settings/:section`
- **Sections:** Brokers (Groww, Upstox), Risk Guardrails, Security & 2FA (+ passkeys).
- **Improve:** sticky right rail with per-section health summary; inline "test connection" buttons; risk inputs with unit hints and last-saved indicator.

### 4.14 Auth pages `/login`, `/forgot-password`, `/reset-password`
- **Flow:** identifier-first -> auto biometric (conditional UI) -> password fallback -> post-login passkey enroll prompt -> redirect.
- **Improve:** cap the biometric auto-prompt to once per session, show "signed in with device X" after login, and add rate-limit-aware copy on repeated failures.

### 4.15 404 `/404`
- Fine; add links to Dashboard and the palette hint.

---

## 5. Recommended design-system upgrades

1. **Tokens over ad-hoc classes.** `tailwind.config.js` has only fonts. Add a `theme.extend.colors` semantic palette (`surface-0..3`, `success`, `danger`, `warning`, `info`, `paper`), plus `borderRadius`, `fontSize` scale for dense tables. This removes the hard-coded `slate-900/75` strings across pages.
2. **Primitive hardening.** `Button`, `Input`, `Card`, `Table`, `Badge` should own variants (density, focus ring, loading) so pages stop re-styling.
3. **`AsOf` + `LiveDot` components.** Shared staleness indicator and pulse dot (reduced-motion aware).
4. **`StatTile` component.** The metric tile pattern (`value`, `label`, `delta`, `tone`) is duplicated in Dashboard and desks.
5. **`EmptyState` component.** icon + title + one-line why + primary action.
6. **Chart wrappers.** `CandleChart` (lightweight-charts) and `LineChart` (lightweight-charts area) with a common responsive container, replacing the SVG equity chart.

---

## 6. Prioritised plan (proposed)

| # | Ticket | Scope | Effort | Impact |
|---|---|---|---|---|
| UX-01 | Unified `/desk` blotter (positions/orders/fills/holdings, inline close) | new page + table | M | High |
| UX-02 | Staleness system: `AsOf`, `LiveDot`, change-flash | shared components + card headers | S | High |
| UX-03 | Replace SVG equity chart with lightweight-charts area | Backtest + Dashboard | S | High |
| UX-04 | Font strategy: self-host Inter + JetBrains Mono, fallback to system | web | S | Medium |
| UX-05 | Three.js loading policy + preference toggle | web perf | S | High |
| UX-06 | Global paper/live mode context | context + pages | S | Medium |
| UX-07 | Palette actions (start/stop, square off, compact toggle) | CommandPalette | M | Medium |
| UX-08 | Option chain ATM highlight + contract drawer | OptionChainPage | M | Medium |
| UX-09 | Compact density mode + tokens in Tailwind config | design system | M | Medium |
| UX-10 | Table a11y (sortable, focusable rows, aria-sort) | ui/table | S | Medium |
| UX-11 | Settings section extraction + rail status | SettingsPage | M | Medium |
| UX-12 | Mobile action bar on desks | AppShell/layout | S | Medium |
| UX-13 | Empty-state actions + format helpers (`lib/format.ts`) | many pages | S | Low |
| UX-14 | Skip link, focus-visible baseline, `aria-current`, per-route titles | layout | S | Low |
| UX-15 | Toast/banner stacking priority | ui/toast + Header | S | Low |

Suggested order: UX-02 -> UX-03 -> UX-05 -> UX-01 -> UX-06 -> UX-04 -> the rest by page ownership.

**Shipped 2026-12-17:** UX-01 (`/desk` unified blotter: positions/orders/history/holdings tabs, paper inline close with exit-price dialog + live net-P&L preview, Upstox holdings, `AsOf` staleness), UX-02 (`AsOf`/`LiveDot` in `components/ui/as-of.tsx`, wired into Bot Control + Dashboard), UX-03 (equity curve now a responsive lightweight-charts area series with crosshair), UX-04 (Inter + JetBrains Mono loaded in `index.html`), UX-05 (`EffectsPreferenceContext`: persisted cross-tab Three.js toggle surfaced in Settings -> Appearance; `QuantFieldCanvas` only mounted when enabled, so the 533 kB lazy chunk is never requested otherwise; defaults honour `prefers-reduced-motion`, Save-Data and low-memory devices), UX-06 (`TradingModeContext` + `ModeToggle`: Dashboard and /desk share one persisted PAPER/LIVE mode), UX-10 (`scope="col"` on all `TableHead`, `Caption`, and a `useTableSort`/`SortableHeaderCell` primitive with `aria-sort` + polite live-region announcements, wired into the /desk trade history), UX-14 (skip-to-main link, `main#main-content` landmark, `aria-current` on nav links, per-route `document.title` via `useDocumentTitle`), UX-12 (`MobileActionBar` bottom nav: quick links to Dashboard/Desk/Pulse/Bot plus menu trigger, safe-area aware, `lg:hidden`), UX-09 (`density-compact` opt-in class tightening Card/Table primitives, semantic `surface`/`success`/`danger`/`warning`/`info`/`paper` colors and a dense `3xs`/`2xs` type scale in `tailwind.config.js`, persisted compact-density toggle in Settings → Appearance, applied on /desk), UX-07 (`CommandPalette` now runs safe instant actions, compact density / paper-live mode / 3D effects, alongside page jumps; trading start/stop and square-off deliberately stay on their guarded desks), UX-08 (ATM row highlighted from the live spot quote with a badge and auto-scroll-to-ATM, plus a contract drawer per CE/PE leg showing LTP, OI, volume, IV, delta, moneyness and intrinsic vs time value), UX-11 (rail extracted to `components/SettingsRail.tsx` with per-section status chips: broker connectivity, risk cap, 2FA state, plus the operator readiness snapshot), UX-13 partial (`lib/format.ts` helpers), UX-15 partial (focus-visible ring baseline on `Button`/`Input`). Verified: typecheck 7/7 · lint 0 errors · 146 tests pass · build 5/5.

**Shipped 2026-12-20 (PRs #2, #4, #5, #6):** Completed UX-02 with `FlashNumber` (`components/ui/flash-number.tsx`, 300ms directional emerald/rose tick flash with `prefers-reduced-motion` guard) wired into `/desk` (cash, value, day P&L, LTP, unrealized P&L, holdings) and Option Chain CE/PE LTP; extended `density-compact` + `useTableSort`/`SortableHeaderCell` to Option Chain, Audit Logs, and Trade Auditor; added happy-dom component tests (`apps/web/test/components.test.tsx`, root `bunfig.toml` preload) and Playwright E2E coverage (`auth-entry.e2e.ts`, `routing.e2e.ts`, `authenticated.e2e.ts`). Verified: 183 unit/component tests pass · 14 Playwright E2E specs · typecheck 7/7 · lint 0 errors · build 5/5.

---

## 7. Explicit comparisons

| Feature | Hyperliquid | Binance / Groww | TradingView | This app |
|---|---|---|---|---|
| Central trading surface | Chart + order panel | Order ticket + depth | Chart-first | Dashboard cards, no unified blotter |
| Latency signal | Live L2 book, ms updates | Live ticker flash | Realtime | Polling 5-30s, no staleness UI |
| Command/actions | Keyboard-first | Limited | Shortcuts | Palette navigates only |
| Onboarding | Minimal | Guided | Heavy | Strong Academy, weak contextual links |
| Safety UX | Wallet confirmation | Order preview | - | Best-in-class gates, 2FA, kill switch |

The product's distinctive advantage is the **learn + trade + audit loop** (Academy -> Builder -> Backtest -> Paper -> Live -> Auditor) combined with strict safety gating. The UI should lean into that loop: every screen should answer "what do I do next", and the blotter/latency items above are what make it feel like a professional desk instead of a reporting dashboard.
