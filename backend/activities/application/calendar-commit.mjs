import { stableJSON } from '../../common/canonical-json.mjs';
import { sha256 } from '../../common/hash.mjs';
export const validCommandId = (id) => typeof id === 'string' && /^[-\w]{8,80}$/.test(id);
export const receiptQuery = (db, id) => db.prepare('SELECT fingerprint FROM os_activity_requests WHERE id=?').bind(id);
export const calendarSignature = (values) => sha256(stableJSON(values));
export const checkReceipt = (r, signature) => ({ status: r.fingerprint === signature ? 'applied' : 'conflict' });
export async function calendarCommit(db, principal, id, signature, predicate, values, makeMutation) {
	const token = crypto.randomUUID(),
		guard = 'EXISTS(SELECT 1 FROM os_activity_requests WHERE id=? AND token=?)';
	const owner = '(SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?)';
	const mutation = makeMutation(guard, id, token);
	await db.batch([
		db
			.prepare('INSERT OR IGNORE INTO os_activity_requests(id,fingerprint,token) SELECT ?,?,? WHERE ' + owner + ' AND ' + predicate)
			.bind(id, signature, token, principal, ...values),
		...(Array.isArray(mutation) ? mutation : [mutation]),
	]);
	const receipt = await receiptQuery(db, id).first();
	return receipt ? checkReceipt(receipt, signature) : { status: 'stale' };
}
