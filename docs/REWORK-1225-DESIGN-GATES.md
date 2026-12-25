# Design engineering gates (25 Dec 2026)

Nas 07:28: design must follow phases, not an all-at-once reskin. Functional regressions and data continuity remain independent release batches. The Nutrition quality-bar branch c394616 is a local reference awaiting acceptance, not permission to redesign every page.

## Phase 0 — baseline and inventory
- Capture the same synthetic dataset and viewport for 14 routes in dark/light; inventory actual computed surface/spacing/control styles and component owner. Record old verified reference(s) from PDFs plus the current production layout, not invented screenshots.
- Freeze current UI geometry, data/behavior and baseline accessibility/performance. Exclude content changes, data calculations, live records and business logic from visual patch.
- Output: a concise baseline matrix, prioritized deviations and one benchmark screen, with reproducible screenshot/test entrypoints.

## Phase 1 — foundations
- Define semantic colors, typography, spacing and radius; responsive using intrinsic sizing, grid minmax, container/media rules and clamp where justified, no fixed patches per page; contrast targets WCAG AA text/interactive states. System/light/dark and reduced motion are respected.
- No structural rearrangement, no added ornamental shadows on static content. Visual test one representative page (Nutrizione), same inputs and geometry; count overflow and computed colors. Compare before/after; obtain acceptance for the design direction before advancing.
- Output: documented shared tokens, visual snapshots at 320/375/1440/1792, red-to-green regressions, explicit tradeoffs.

## Phase 2 — components and surfaces
- Shared Button/Panel/Badge/Input/Modal/Menu/etc. styles; one source per semantic role. Floating-only glass (navigation, dialogs, menus, floating controls) with graceful reduced-motion/no-blur fallback. Static content opaque.
- Prove a one-token update affects all instances, no page-specific override except documented layout. Compare alignment against PDF optical/geometry principles. Before/after across representative views; no DOM order, data, text, size/place changes unless explicitly approved.
- Gate: keyboard/focus, touch min 44px, contrast and no nested glass, unchanged behavior. Small reviewed release diff rather than bundle with unrelated layout changes.

## Phase 3 — hierarchy and dynamic layout
- This is separate product/layout work, not a reskin. Apply actual DOM ordering and responsive grids, meaningful density and priority, not hiding information by threshold or empty background. User-editable presentation settings use bounded stable IDs, verified shared contract and CAS. Essential controls stay reachable; default preserves behavior until accepted layout changes.
- Nutrition first: target diary visibility and four macro cells; test before/after fold, missing data, 30 micronutrients, mobile and 27-inch desktop. Follow route by route. No structural changes without explicit approval unless already requested (editor/view preferences themselves authorized).
- Gate: saved preferences survive reload, keyboard drag alternative and reset, zero overflow, no data change, compare screenshot/DOM order; feature behavior tests remain green.

## Phase 4 — microinteractions
- Per-digit odometer only changed digits, press spring with release overshoot, drag lift, useful swipe actions, checkmark draw after confirmed write. Transform/opacity only where feasible, no expensive layout animations, prefers-reduced-motion. No animation used to conceal slow fetch or incorrect state.
- Gate: unchanged/changed digit test, accessibility labels, keyboard equivalents, reduced-motion, cancel/retry/failed commands, frame responsiveness and no repeated effects.

## Phase 5 — integrated visual and release verification
- 14 routes × themes × widths, actual CSS computed states and keyboard/touch, accessibility scan plus manual contrast/VoiceOver/Safari, performance LCP/CLS/INP measurements labeled laboratory vs field. Continue device testing independently.
- Release only exact verified code with before/after and diff summaries. Keep independent functional releases from aesthetic acceptance; never declare later phases complete because one screenshot looks good. No private data in artifacts or logs.
