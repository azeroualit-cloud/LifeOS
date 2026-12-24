import type { ButtonHTMLAttributes, ReactNode } from 'react';
export function Button({
	children,
	variant = 'secondary',
	className = '',
	...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary'; children: ReactNode }) {
	return (
		<button {...props} className={`button button--${variant} ${className}`.trim()}>
			{children}
		</button>
	);
}
export function Panel({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className="panel">
			<h2>{title}</h2>
			{children}
		</section>
	);
}
