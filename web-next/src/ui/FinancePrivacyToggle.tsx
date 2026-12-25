import type { ComponentProps } from 'react';
import { useFinancePrivate, setFinancePrivate, maskedMoney } from '../core/finance-privacy';
import { Button } from './primitives';
import './finance-privacy.css';
export function FinancePrivacyToggle() {
	const hidden = useFinancePrivate();
	return (
		<Button
			className="finance-privacy-toggle"
			aria-pressed={hidden}
			aria-label="Nascondi importi"
			title="Privacy visiva: importi su questo dispositivo"
			onClick={() => setFinancePrivate(!hidden)}
		>
			{hidden ? 'Mostra \u20ac' : 'Nascondi \u20ac'}
		</Button>
	);
}
// Do not mount the actual amount or its value attribute in private mode. The draft stays with its parent.
export function PrivateMoneyInput({ sensitive = true, ...props }: ComponentProps<'input'> & { sensitive?: boolean }) {
	const hidden = useFinancePrivate();
	if (!sensitive || !hidden) return <input {...props} />;
	return (
		<input
			id={props.id}
			aria-label={props['aria-label']}
			className={props.className}
			type="text"
			value={maskedMoney}
			disabled
			readOnly
			title="Mostra gli importi per modificare"
		/>
	);
}
