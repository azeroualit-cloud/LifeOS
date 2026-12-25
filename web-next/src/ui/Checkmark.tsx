import './checkmark.css';
export function Checkmark({ checked }: { checked: boolean }) {
	return (
		<span aria-hidden="true" className={'habit-check' + (checked ? ' habit-check--drawn' : '')}>
			<svg viewBox="0 0 20 20" aria-hidden="true">
				<g transform="translate(4 10.5) rotate(45)">
					<path className="checkmark-stroke checkmark-stroke--first" d="M0 0 H5.6568542495" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
				</g>
				<g transform="translate(8 14.5) rotate(-48.3664606634)">
					<path className="checkmark-stroke checkmark-stroke--second" d="M0 0 H12.0415945788" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
				</g>
			</svg>
		</span>
	);
}
