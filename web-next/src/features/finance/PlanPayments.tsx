import { usePrivateMoney } from '../../core/finance-privacy';
import { Button } from '../../ui/primitives';
import type { Payment } from './plans-api';

export const paymentNeedsAction = (payment: Payment) => ['pending', 'deleting'].includes(payment.status);

export function PlanPayments({
	payments,
	blocked,
	onResume,
	onDelete,
	attention = false,
}: {
	payments: Payment[];
	blocked: boolean;
	onResume: (payment: Payment) => void;
	onDelete: (payment: Payment) => void;
	attention?: boolean;
}) {
	const money = usePrivateMoney();
	if (!payments.length) return null;
	return (
		<div className="operational-list operational-list--payments" data-plan-attention={attention || undefined}>
			{attention && <h3>Da completare</h3>}
			<div className="operational-list__rows">
				{payments.map((payment) => (
					<div key={payment.id} className="category-row operational-row">
						<div>
							<strong>{payment.status === 'posted' ? 'Pagamento registrato' : 'Pagamento da verificare'}</strong>
							<p className="muted">
								{payment.date} · {money(payment.amountCents)}
							</p>
						</div>
						<div className="actions">
							{paymentNeedsAction(payment) && (
								<Button variant="primary" disabled={blocked} onClick={() => onResume(payment)}>
									{payment.status === 'deleting' ? 'Completa eliminazione' : 'Completa registrazione'}
								</Button>
							)}
							<Button disabled={blocked || payment.status !== 'posted'} onClick={() => onDelete(payment)}>
								Elimina pagamento
							</Button>
						</div>
					</div>
				))}
			</div>
		</div>
	);
}
