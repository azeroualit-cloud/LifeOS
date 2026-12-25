import { useLayoutEffect, useRef, useState, type ReactNode, type PointerEvent } from 'react';
import { Button } from './primitives';
import './reorder.css';
export function moveID(ids: string[], from: string, to: string) {
	const a = ids.indexOf(from),
		b = ids.indexOf(to);
	if (a < 0 || b < 0 || a === b) return ids;
	const result = [...ids];
	result.splice(a, 1);
	result.splice(b, 0, from);
	return result;
}
type Drag = {
	id: string;
	pointer: number;
	y: number;
	original: string[];
	slots: { id: string; center: number }[];
	active: boolean;
	next: string[];
};
export function ReorderList({
	items,
	disabled,
	onReorder,
	render,
}: {
	items: { id: string; label: string }[];
	disabled: boolean;
	onReorder: (ids: string[]) => void;
	render: (id: string) => ReactNode;
}) {
	const ids = items.map((i) => i.id),
		[preview, setPreview] = useState<string[] | null>(null),
		[dragging, setDragging] = useState<string | null>(null),
		drag = useRef<Drag | null>(null),
		listRef = useRef<HTMLDivElement>(null),
		nodes = useRef(new Map<string, HTMLDivElement>()),
		positions = useRef(new Map<string, number>());
	function reset() {
		drag.current = null;
		setDragging(null);
		setPreview(null);
	}
	function start(e: PointerEvent<HTMLSpanElement>, id: string) {
		if (disabled || !e.isPrimary || e.button !== 0) return;
		const slots = ids.flatMap((key) => {
			const rect = nodes.current.get(key)?.getBoundingClientRect();
			return rect ? [{ id: key, center: rect.y + rect.height / 2 }] : [];
		});
		if (slots.length !== ids.length) return;
		drag.current = { id, pointer: e.pointerId, y: e.clientY, original: ids, slots, active: false, next: ids };
		listRef.current?.setPointerCapture(e.pointerId);
		e.preventDefault();
	}
	function move(e: PointerEvent<HTMLDivElement>) {
		const d = drag.current;
		if (!d || d.pointer !== e.pointerId || disabled) return;
		if (!d.active) {
			if (Math.abs(e.clientY - d.y) < 6) return;
			d.active = true;
			setDragging(d.id);
		}
		const nearest = d.slots.reduce((a, b) => (Math.abs(a.center - e.clientY) <= Math.abs(b.center - e.clientY) ? a : b));
		const next = moveID(d.original, d.id, nearest.id);
		if (next.join('\0') !== d.next.join('\0')) {
			d.next = next;
			setPreview(next);
		}
	}
	function finish(e: PointerEvent<HTMLDivElement>) {
		const d = drag.current;
		if (!d || d.pointer !== e.pointerId) return;
		if (d.active && !disabled && d.original.join('\0') === ids.join('\0') && d.next.join('\0') !== ids.join('\0')) onReorder(d.next);
		reset();
	}
	const visible = preview && preview.length === ids.length && preview.every((id) => ids.includes(id)) ? preview : ids;
	const orderKey = visible.join('\0');
	useLayoutEffect(() => {
		const media = matchMedia('(prefers-reduced-motion: reduce)');
		const stopActiveMotion = () => {
			if (!media.matches) return;
			for (const node of nodes.current.values())
				for (const animation of node.getAnimations()) if (animation.id === 'reorder-flip') animation.cancel();
		};
		media.addEventListener('change', stopActiveMotion);
		stopActiveMotion();
		return () => media.removeEventListener('change', stopActiveMotion);
	}, []);
	useLayoutEffect(() => {
		const next = new Map<string, number>();
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		const spring = getComputedStyle(document.documentElement).getPropertyValue('--lifeos-spring-release').trim();
		const motionOK = !reduced && CSS.supports('animation-timing-function', spring);
		for (const [id, node] of nodes.current) {
			for (const a of node.getAnimations()) if (a.id === 'reorder-flip') a.cancel();
			const y = node.getBoundingClientRect().top;
			next.set(id, y);
			const previous = positions.current.get(id);
			if (motionOK && id !== dragging && previous !== undefined && Math.abs(previous - y) > 1) {
				const animation = node.animate([{ transform: `translateY(${previous - y}px)` }, { transform: 'translateY(0)' }], {
					duration: 320,
					easing: spring,
				});
				animation.id = 'reorder-flip';
			}
		}
		positions.current = next;
	}, [orderKey, dragging]);
	return (
		<div
			ref={listRef}
			className="reorder-list"
			onPointerMove={move}
			onPointerUp={finish}
			onPointerCancel={reset}
			onLostPointerCapture={reset}
		>
			{visible.map((id, i) => {
				const label = items.find((r) => r.id === id)?.label ?? id;
				return (
					<div
						ref={(node) => {
							if (node) nodes.current.set(id, node);
							else nodes.current.delete(id);
						}}
						key={id}
						className={'reorder-row' + (dragging === id ? ' reorder-row--lift' : '')}
						data-reorder-id={id}
					>
						<span className="reorder-handle" onPointerDown={(e) => start(e, id)} title={'Trascina ' + label} aria-hidden="true">
							⠿
						</span>
						<div className="reorder-content">{render(id)}</div>
						<div className="reorder-buttons">
							<Button
								aria-label={'Sposta su ' + label}
								disabled={disabled || dragging !== null || i === 0}
								onClick={() => onReorder(moveID(ids, id, ids[i - 1]!))}
							>
								↑
							</Button>
							<Button
								aria-label={'Sposta giù ' + label}
								disabled={disabled || dragging !== null || i === visible.length - 1}
								onClick={() => onReorder(moveID(ids, id, ids[i + 1]!))}
							>
								↓
							</Button>
						</div>
					</div>
				);
			})}
		</div>
	);
}
