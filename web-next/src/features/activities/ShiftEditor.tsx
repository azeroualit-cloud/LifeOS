import { useState } from 'react';
import { Button, Panel } from '../../ui/primitives';
import type { ActivityView, ActivityCommand } from './api';
export const shiftLabels: Record<string, string> = {
	morning: 'Mattina',
	afternoon: 'Pomeriggio',
	night: 'Notte',
	rest: 'Riposo',
	holiday: 'Ferie',
	erase: 'Cancella turno',
};
export function ShiftEditor({
	view,
	disabled,
	submitDisabled = false,
	onSave,
	onCancel,
}: {
	view: ActivityView;
	disabled: boolean;
	submitDisabled?: boolean;
	onSave: (c: ActivityCommand) => void;
	onCancel: () => void;
}) {
	const [day, setDay] = useState(view.today.slice(0, 7) === view.month ? view.today : view.month + '-01');
	const token = view.shiftTokens[day],
		current = view.shifts.find((s) => s.day === day)?.kind ?? 'erase';
	return (
		<Panel title="Turno">
			<label>
				Giorno del turno
				<input
					type="date"
					value={day}
					min={view.month + '-01'}
					max={Object.keys(view.shiftTokens).at(-1)}
					onChange={(e) => setDay(e.target.value)}
					disabled={disabled}
				/>
			</label>
			<div className="shift-buttons">
				{Object.entries(shiftLabels).map(([kind, label]) => (
					<Button
						key={kind}
						className={'shift-action shift--' + kind}
						aria-pressed={kind === current}
						disabled={disabled || submitDisabled || !token}
						onClick={() => onSave({ type: 'paint_shift', requestId: crypto.randomUUID(), day, kind, expectedToken: token! })}
					>
						{label}
					</Button>
				))}
			</div>
			<Button onClick={onCancel} disabled={disabled}>
				Chiudi
			</Button>
		</Panel>
	);
}
