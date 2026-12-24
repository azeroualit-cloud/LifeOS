import { useEffect, useRef } from 'react';
function Digit({ char }: { char: string }) {
	const prev = useRef(char);
	const old = prev.current,
		changed = /^\d$/.test(old) && /^\d$/.test(char) && old !== char;
	useEffect(() => {
		prev.current = char;
	}, [char]);
	return /^\d$/.test(char) ? (
		<span className={`digit${changed ? ' digit--rolling' : ''}`} key={char}>
			{changed && <span className="digit-prev">{old}</span>}
			<span className="digit-next">{char}</span>
		</span>
	) : (
		<span>{char}</span>
	);
}
// Tokens are positioned from the right so separators and unchanged trailing digits stay still.
export function Odometer({ text }: { text: string }) {
	const parts = Array.from(text);
	return (
		<span className="odometer" role="img" aria-label={text}>
			<span aria-hidden="true">
				{parts.map((char, i) => (
					<Digit char={char} key={parts.length - i} />
				))}
			</span>
		</span>
	);
}
