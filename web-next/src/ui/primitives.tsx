import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
export function Button({
	children,
	variant = 'secondary',
	className = '',
	wrapLabel = false,
	...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary'; children: ReactNode; wrapLabel?: boolean }) {
	return (
		<button {...props} className={`button button--${variant}${wrapLabel ? ' button--wrap-label' : ''} ${className}`.trim()}>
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

export function Metric({
	label,
	children,
	valueProps,
}: {
	label: ReactNode;
	children: ReactNode;
	valueProps?: HTMLAttributes<HTMLElement> & { [key: `data-${string}`]: string | undefined };
}) {
	return (
		<div className="metric">
			<span className="muted">{label}</span>
			<strong {...valueProps} className={['metric-value', valueProps?.className].filter(Boolean).join(' ')}>
				{children}
			</strong>
		</div>
	);
}
