import { useEffect, useId, useRef, useState, type InputHTMLAttributes } from 'react';

/* Preserve native constraint validation and its focus behavior. The adjacent
 * message survives the transient browser popup and is cleared upon correction. */
export function NativeValidatedInput({ onChange, onInvalid, ...props }: InputHTMLAttributes<HTMLInputElement> & { 'aria-label': string }) {
	const id = useId();
	const [error, setError] = useState('');
	const input = useRef<HTMLInputElement>(null);
	useEffect(() => {
		if (error && input.current && !props.disabled) setError(input.current.validationMessage);
	}, [error, props.value, props.min, props.max, props.step, props.required, props.disabled]);
	return (
		<>
			<input
				{...props}
				ref={input}
				aria-invalid={error ? true : undefined}
				aria-describedby={error ? id : undefined}
				onInvalid={(e) => {
					const field = e.currentTarget;
					const details = field.closest('details');
					if (details && !details.open) {
						details.open = true;
						if (field.form?.querySelector('input:invalid, select:invalid, textarea:invalid') === field) {
							requestAnimationFrame(() => {
								if (field.isConnected && !field.validity.valid) field.focus();
							});
						}
					}
					setError(e.currentTarget.validationMessage);
					onInvalid?.(e);
				}}
				onChange={(e) => {
					if (error) setError(e.currentTarget.validationMessage);
					onChange?.(e);
				}}
			/>
			{error && <small id={id}>{error}</small>}
		</>
	);
}
