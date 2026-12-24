import { useRef, useState, type PointerEvent, type MouseEvent, type ReactNode, type CSSProperties, type HTMLAttributes } from 'react';
import './swipe.css';
type Gesture = { id: number; x: number; y: number; axis: 'pending' | 'horizontal' | 'vertical'; delta: number };
// Touch/pen only. A horizontal intent must win before capture; vertical scroll
// and all existing keyboard/button actions remain available. No delete gesture.
export function SwipeGesture({
	children,
	className = '',
	disabled = false,
	onLeft,
	onRight,
	...rest
}: {
	children: ReactNode;
	className?: string;
	disabled?: boolean;
	onLeft?: () => void;
	onRight?: () => void;
} & HTMLAttributes<HTMLDivElement>) {
	const state = useRef<Gesture | null>(null),
		preventClick = useRef(false),
		[delta, setDelta] = useState(0),
		[drag, setDrag] = useState(false);
	function down(e: PointerEvent<HTMLDivElement>) {
		preventClick.current = false;
		if (
			disabled ||
			(!onLeft && !onRight) ||
			!['touch', 'pen'].includes(e.pointerType) ||
			e.isPrimary === false ||
			(e.target as HTMLElement).closest('button,a,input,select,textarea,summary,label')
		)
			return;
		state.current = { id: e.pointerId, x: e.clientX, y: e.clientY, axis: 'pending', delta: 0 };
	}
	function move(e: PointerEvent<HTMLDivElement>) {
		const s = state.current;
		if (!s || s.id !== e.pointerId || disabled) return;
		const dx = e.clientX - s.x,
			dy = e.clientY - s.y;
		if (s.axis === 'pending' && Math.max(Math.abs(dx), Math.abs(dy)) >= 9) {
			s.axis = Math.abs(dx) > Math.abs(dy) * 1.25 ? 'horizontal' : 'vertical';
			if (s.axis === 'horizontal') {
				try {
					e.currentTarget.setPointerCapture(e.pointerId);
				} catch {
					/* Synthetic or cancelled pointer */
				}
				setDrag(true);
			}
		}
		if (s.axis !== 'horizontal') return;
		s.delta = dx;
		const supported = dx < 0 ? !!onLeft : !!onRight;
		setDelta(Math.sign(dx) * Math.min(96, Math.abs(dx) * (supported ? 0.55 : 0.15)));
	}
	function end(e: PointerEvent<HTMLDivElement>, cancel = false) {
		const s = state.current;
		if (!s || s.id !== e.pointerId) return;
		state.current = null;
		setDrag(false);
		setDelta(0);
		if (cancel || disabled || s.axis !== 'horizontal') return;
		const threshold = Math.min(72, e.currentTarget.clientWidth * 0.25);
		if (Math.abs(s.delta) < threshold) return;
		const action = s.delta < 0 ? onLeft : onRight;
		if (action) {
			preventClick.current = true;
			action();
		}
	}
	function click(e: MouseEvent<HTMLDivElement>) {
		if (preventClick.current && e.detail !== 0) {
			preventClick.current = false;
			e.preventDefault();
			e.stopPropagation();
		}
	}
	return (
		<div
			{...rest}
			className={`swipe-gesture${drag ? ' swipe-gesture--drag' : ''}`}
			style={{ '--swipe-offset': `${delta}px` } as CSSProperties}
			onPointerDown={down}
			onPointerMove={move}
			onPointerUp={(e) => end(e)}
			onPointerCancel={(e) => end(e, true)}
			onLostPointerCapture={(e) => {
				// Touch initially captures the child implicitly. Its bubbling loss when
				// capture transfers to this wrapper is not a cancelled gesture.
				if (e.target === e.currentTarget) end(e, true);
			}}
			onClickCapture={click}
		>
			<div className={`swipe-surface ${className}`}>{children}</div>
		</div>
	);
}
