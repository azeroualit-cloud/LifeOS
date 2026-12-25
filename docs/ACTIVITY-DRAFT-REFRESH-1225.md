# Ordinary Calendar/Activity draft during same-month transient failure

Base ab7c10a, isolated authenticated synthetic stage, ordinary events/tasks only.
No personal editor, access, shared query, pending command, CSS, API or backend
change; no deployment. Existing selected-day B and monthly mode unchanged.

Actual Calendar new recurring-event draft: title, notes, Oct15 day, 09:47–10:33,
location, weekly through Nov12. Ordinary Aggiorna GET503 unmounted it; retry200
reset all except selected date. Existing row count 1→1; two GETs, zero POSTs.
Shared ordinary task form had same behavior. Two independent red tests on exact
baseline fail at missing active field (not artificial invalid data or API writes).

Candidate preserves the same-month ordinary form descriptor and minimal form
initialization options (category choices, civil day/month), not the whole
ActivityView or stale agenda. Explicit status explains retained disabled draft.
Existing transient failure categories and exact selected month/session checks
control retention; fresh same-month and matching category required before submit
at form and Page boundary. If a category disappears during retry, the existing
selection is shown as unavailable; choose a current one without losing title or
other fields. Existing stale task token remains unchanged. Pending/receipt and
all other editors keep their existing paths. New month still clears old ordinary
editor; selected-day navigation remains guarded while form is active.

Actual manual explicit held retry tests: eight recurring-event values and task
fields remain exact, no write before verification, one applied receipt each,
one DB row added, canonical date/time values and recurrence
command preserved. Direct fixture category removal after first 503 requires user
select a current category before one accepted write; authoritative identity
metadata `list_kind` verified. First category test run reached save and failed
on a test-only nonexistent column (`os_events.category`), corrected to actual
metadata schema, not weakening the persisted category assertion.

Strict TypeScript/Vite build green. 15 existing ordinary browser regressions
passed (Calendar selected-day/month, shift, recurring series, task CRUD/drag,
category, routine and date/hash guards) plus both new draft cases in first run.
After correcting only the category metadata query, all three new cases 3/3
green. Combined 18 distinct passed; no private/access test run.
