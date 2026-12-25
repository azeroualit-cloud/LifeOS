# Shared Checkmark geometric alignment (Phase 2, 25 Dec 2026)

Independent actual red: Calendar ordinary event icon-only Button width44 height44 padding6, child Checkmark26x26 geometric center dx-2/dy0 at 320. Activities task icon-only Button width60 height44 pad6/16 child26x26 center dx0/dy0. Existing task geometry was correct. One shared selector for `.button > .habit-check:only-child` centers the fixed child via automatic inline margins. Does not affect icon-plus-text habit row, change button dimensions/padding, motion or palette. Not a new icon style or optical judgement.

GREEN in actual Chromium: both themes, 320/375/1440/1792, exact sizes/padding unchanged, both centers dx0/dy0; keyboard complete and reopen persist existing action; 10/10 browser cases including ordinary Calendar/Activities, floating nav focus at 375/200% zoom and shared swipe. Build passes. No deployment.
