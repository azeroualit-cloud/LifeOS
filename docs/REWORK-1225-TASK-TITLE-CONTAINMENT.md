# Task title containment (Phase 2, 25 Dec 2026)

Independent RED on the verified root 82911db: valid 160-character synthetic ordinary task title rendered 1357.08px wide within the fixed swipe clipping surface (254/309/540/716px at 320/375/1440/1792 viewport). Root scrollWidth alone falsely passed. Existing gesture `overflow-x:clip` remains unchanged; only intrinsic sizing and wrapping of the flexible task copy are corrected. Actual test ranges verify every text fragment contained, not merely root geometry.

GREEN on scoped wrapping: measured longest fragment bounds245.75/305.125/534.1875/712.328125px, 6/5/3/2 lines respectively, inside unchanged clip; short title stays90.515625x19px / one line. Both themes, keyboard focus not obstructed, 44px action, real D1 action completion and reopen, shared swipe and focus regressions. No new layout ordering, colors, padding or glyph sizes. See REWORK-1225-ALIGNMENT-CONTAINMENT.md for primary reflow references. No deployment.
