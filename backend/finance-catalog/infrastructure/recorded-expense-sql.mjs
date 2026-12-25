// Shared recorded-ledger semantics for reports and rule observations.
// SQL aliases m (movement), c (resolved category); bounds are civil [from,to).
export const recordedExpenseFilter = `m.account IN ('Trade Republic','Revolut') AND m.status='Eseguito' AND m.movement_type='Spesa' AND m.amount<0 AND m.actual_date>=? AND m.actual_date<?`;
export const expenseCents = 'CAST(ROUND(-m.amount*100) AS INTEGER)';
export const resolvedExpenseCategory = "c.kind='expense'";
export const unresolvedExpenseCategory = "c.id IS NULL OR c.kind<>'expense'";
