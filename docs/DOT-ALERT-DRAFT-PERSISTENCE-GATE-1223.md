# Saved IF/AND/OR draft feasibility — 23 December 2026

Exact candidate reviewed: 17d9ce0. No production, native, web, backend, schema or actual user data changed.

Existing getSettings/saveSettings routes cannot safely add independently saved drafts:
- HUB_KEYS in backend/bloom-foods/bloomfoods.mjs does not include a draft-only key. Both getSettings and saveSettings reject synthetic 'alert-drafts' with "Impostazione sconosciuta."
- web_settings has key TEXT PRIMARY KEY, no account field. The action accepts env, key, doc, timestamp, optional expected revision. Actual account isolation depends on upstream authenticated routing/database binding, which was not verified. Do not equate SQLite fixtures with production identity isolation.
- The alerts setting currently uses read-then-unconditional-UPSERT and ignores expectModified. Only finance-categories negotiates an atomic conditional revision; the native/web active alerts document is v2. Saving a draft through another field of this same document could overwrite active rules or be discarded by another client.
- Synthetic actual Worker SQLite reproduction: save alerts rule one at t=1797990000000; read t; save newer rule two at t+1; save stale doc with rule one + synthetic draft at t+2 and expected=t. Result saved:true; readback rule one, draft length 1; newer active rule two lost. A separate key is explicitly rejected. Thus a draft implementation using this route is unsafe even if it checks the returned saved flag.
- Existing preview is kept explicitly transient and manual, not a notification. No automatic rules, hour periods or fake save action.

Future acceptance needs a dedicated versioned key, mandatory atomic CAS and strict server-side document validation, safe unknown/missing response handling, account-bound read/write authorization and actual cross-client/route isolation, no reuse of active alerts document. Persist conditions only, not entered sample values. Existing v2 alert behavior must be unchanged. These are new protocol work, not safe to activate on the existing settings route.
