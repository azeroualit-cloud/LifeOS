# Design engineering gates (25 December 2026 — revised top-down)

Nas 07:33 explicitly corrected order: begin with structure and screen states, then components, then color/contrast and motion. Supersedes color-first sequence. Existing Nutrition CSS quality bar c394616 remains isolated and is NOT the approved visual direction nor a blocker for functional fixes. The user wants autonomous engineering in stages; no batch aesthetic rewrite and no design-phase claims without evidence. Functional fixes and data continuity remain independent release batches.

Nas 07:40: before implementing each individual point, complete the [evidence-first decision gate](REWORK-1225-DESIGN-EVIDENCE.md): project requirements vs contextual best practices vs personal taste reserved for Nas. Research each point with primary sources, compare actual baseline and alternatives, define measurable acceptance, only then implement. No automatic progression past an undocumented evidence gate; independent work may continue.

## Phase 0 — inventory and information architecture
- Baseline all 14 web routes against old exact release/PDFs; catalog primary user tasks, routes, data dependencies, actual layout and controls. Record missing/duplicate paths and current constraints. Use the same synthetic dataset and supported screen widths, no private records in artifacts.
- Design structure top-down: page purpose, primary action, key data first vs disclosure, navigation, flow, desktop/mobile layout. Prioritize Nutrition, Dashboard, Finance, then remaining routes. Use grayscale wireframes to validate the hierarchy without distracting polish. Identify necessary structural changes explicitly before implementation; visual refactoring never silently changes business logic or data.
- Exit: complete route × purpose × primary action × information priority matrix and named screen skeletons with coherent responsive rules; compare with baseline and obtain direction acceptance for structural changes.

## Phase 1 — interaction/state architecture
Every route and reusable section has a data/interaction state contract, not one generic spinner/error for all contexts:
| State | Behavior / acceptance |
|---|---|
| Empty | Genuine absence only; clear next action and explain filters if relevant. Never substitute empty for unavailable. |
| Loading | Explicit in-progress operation, stable geometry and accessible status; stale content clearly marked if shown. |
| Skeleton | Contextual first-load placeholders only when known geometry and measured benefit warrant them; never imply known values or animate indefinitely. Respect reduced motion. |
| Error | Preserve draft and verified prior data when safe; specific failure, retry and no fabricated zero. |
| Offline | Label stale/unavailable, retain safe draft and dataset scoped journal. Explicit retry of exact idempotent commands; no blind or hidden replay. |
| Success | Confirm only after authoritative receipt/readback; retain correct outcome and focus. |
| Disabled | Explain unavailable prerequisites/permissions; prevent duplicate actions while pending. |
| Conflict | Preserve user's draft, distinguish server revision, allow explicit review; never overwrite or silently clear. |
- Exit: [route/state matrix](REWORK-1225-PHASE1-STATE-MATRIX.md) records independent red-to-green evidence for scoped ordinary error, empty, zero, pending/receipt, navigation, stale conflict and actual offline cases. Scoped Phase 1 accepted 10:48 Italy on exact a33d365: build, canonical243/243, browser222/222, bundle6/6, 37 exact assets and live web100% verified; last three scoped fixes are live. Cold offline reload, other offline operations and exhaustive nested state combinations remain documented limitations, not a claim of 100% coverage. No test tuning to force green.

## Phase 2 — component architecture
- Begin after Phase 1 exact combined acceptance; follow the existing [component ownership audit](REWORK-1225-COMPONENT-OWNERSHIP.md) and evidence-first decision gate. Consolidate only equivalent contracts with measured benefits; domain-specific states, native semantics, preference and recovery invariants remain explicit. No palette or motion change is implied.
- Consolidate shared Button/Panel/Badge/Input/Modal/Menu/Grid/Empty/Loading/Skeleton/Error/Offline/Success etc. components from approved structures and behaviors. Use semantic props, consistent accessibility/focus and state variants; separate domain logic and layout using components and explicit shared contracts rather than backend imports.
- Persistent user-editable layout uses stable bounded IDs, generated neutral contract, CAS, no arbitrary CSS/business rules, keyboard accessible order/hide/reset. Default preserves essential functions; controls and data continuity never disappear.
- Exit: reusable primitives and state components, one change propagates where intended, no duplicated CSS/JS behavior, verified integration through representative pages and 320/375/1440/1792.

## Phase 3 — visual design system
- Only now choose typography, palette, spacing/radius, contrast and surfaces. Dynamic sizing grid/minmax/clamp rather than fixed hacks; static opaque surfaces with no decorative shadow, Liquid Glass limited to floating navigation/menus/dialogs/controls. Theme system/light/dark and accessibility preserved.
- Apply approved quality bar on one structure-approved screen then file-by-file. Visual previews before/after are matched synthetic data and layout states; no arbitrary changes to structure/logic/elements/text/sizes. Manual contrast/VoiceOver/Safari gates separate from automated axe.
- Exit: semantic tokens and styles shared, contrast/design consistency, zero overflow, visual acceptance and screenshots.

## Phase 4 — microinteractions
- Per-digit odometer only changed digits, press spring with release overshoot, drag lift, useful swipe actions, checkmark draw after confirmed write. Transform/opacity wherever feasible, prefers-reduced-motion, no animation to conceal slow/missing data.
- Exit: each interaction tested for normal/disabled/loading/error/offline/conflict, cancellation, keyboard and reduced motion. Do not mix unverified interaction changes with structure or aesthetic release.

## Phase 5 — integrated product release
- 14 routes × states × themes × widths, actual computed style and keyboard/touch, accessibility scan plus manual checks, measured LCP/CLS/INP lab vs field. Continue device testing independently.
- Release only exact verified code with before/after and diff summaries. Keep independent functional releases from aesthetic acceptance; never declare later phases complete because a screenshot looks good. No private data in artifacts/logs.
