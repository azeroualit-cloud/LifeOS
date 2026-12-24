// Shared raw state fingerprint; only its SHA256 is sent to clients. A monotonic
// per-row version protects against ABA through the canonical classification path.
export const fingerprintSQL = `json_array(m.source_row,m.actual_date,m.account,m.status,m.movement_type,m.amount,m.category,m.description,m.merchant,m.notes,m.budget_date,m.competence_months,m.budget_month,m.competence_end,m.monthly_share,m.transfer_id,m.import_id,m.source_name,m.counterparty_account,policy.treatment,policy.recovery_json,link.category_id,link.label_at_write,link.provenance,link.catalog_revision,COALESCE(v.version,0))`;
export const fingerprintJoins = `LEFT JOIN finance_movement_category_v2 link ON link.movement_source_row=m.source_row AND link.account_id=? LEFT JOIN finance_movement_classification_versions_v2 v ON v.movement_source_row=m.source_row AND v.account_id=? LEFT JOIN movement_budget_policies policy ON policy.movement_source_row=m.source_row`;
export async function sha256(value) {
	const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
	return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}
