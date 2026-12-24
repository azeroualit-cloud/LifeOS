import { preparePaymentDeletion } from '../domain/delete-payment.mjs';
import { planCashState, commitPlanPaymentDeletion } from '../infrastructure/delete-payment.mjs';
export async function deletePlanPayment(db, principal, snap, input, c, sig, today) {
	const { next, payment } = preparePaymentDeletion(snap.state, c, input.requestId, sig, today, snap.revision),
		cash = await planCashState(db, principal, payment.movementId);
	if (
		!cash ||
		cash.movement_type !== 'Spesa' ||
		cash.status !== 'Eseguito' ||
		cash.transfer_id ||
		!cash.safe_extra ||
		Math.round(-cash.amount * 100) !== payment.amountCents
	)
		throw Error('Invalid or linked payment movement');
	await commitPlanPaymentDeletion(db, principal, snap, input, sig, next, payment, cash);
}
