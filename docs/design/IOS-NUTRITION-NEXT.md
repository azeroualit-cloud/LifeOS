# Next iPhone design pass: Nutrition first

Diagnosis on build 111: the warm halo is an explicit dark-mode elliptical gradient around the calorie gauge, not a system shadow. The separate bottom quick actions and tab bar both use translucent material, so content competes with the controls. Prioritize a reduction in visual layers before adding motion.

Suggested isolated comparison (not authorization to package/build an IPA):
1. Keep the existing calorie/macro values and tap-through. Remove the decorative halo in the first variant; make range thresholds secondary and keep primary/secondary type roles consistent. No calculation, HealthKit, read/write, or chart-contract change.
2. Keep the goal glance and diary primary; pinned nutrients remain accessible. Prototype density, reading order, long food names and a less intrusive actions surface while retaining both Add Food and Weight. Respect prior approved flows/ordering before changing them.
3. Add a numeric transition only on a confirmed change for the same selected day, not on page load or refresh. Confirmed save can expose one brief checkmark; pending/failure remain explicit. Swipe exposes actions with a button/menu alternative; drag lifts a draggable item only during interaction. A reduced-motion variant retains the same feedback without movement.
4. Compare first glance, time to log food, scrolling under the bottom bar, and editing one long row. Include empty/long days, prior day navigation, dark/light, larger type, VoiceOver, Reduce Motion, and Reduce Transparency. Verify in simulator then on iPhone; no new IPA until the separate packaging gate is approved.

Separate future iPhone work: simplify adding a personal meeting using the web flow; validate Bloom note editor compatibility and export assumptions separately so Nutrition feedback is not mixed with behavior changes.

References: Apple HIG Materials and Motion, Apple Health Summary for progressive disclosure, and MacroFactor Food Log for the entry workflow rather than its visual styling.
