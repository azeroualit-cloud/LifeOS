import './checkmark.css';
export function Checkmark({ checked }: { checked: boolean }) {
	return (
		<span aria-hidden="true" className={'habit-check' + (checked ? ' habit-check--drawn' : '')}>
			<svg viewBox="0 0 20 20" aria-hidden="true">
				<path
					d="M4 10.5 L8 14.5 L16 5.5"
					fill="none"
					stroke="currentColor"
					strokeWidth="2.3"
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			</svg>
		</span>
	);
}
