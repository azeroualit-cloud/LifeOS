import { Checkmark } from '../../ui/Checkmark';
import { shiftLabels } from './ShiftEditor';
import type { ActivityView, ActivityCommand } from './api';
import { Panel, Button } from '../../ui/primitives';
const weekdays = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

export function MonthGrid({ view, disabled, onSave }: { view: ActivityView; disabled: boolean; onSave: (c: ActivityCommand) => void }) {
	const [y, m] = view.month.split('-').map(Number),
		count = new Date(Date.UTC(y!, m!, 0)).getUTCDate(),
		offset = (new Date(Date.UTC(y!, m! - 1, 1)).getUTCDay() + 6) % 7;
	return (
		<Panel title="Mese selezionato">
			<div className="calendar-grid">
				{weekdays.map((d) => (
					<span className="calendar-weekday" key={d}>
						{d}
					</span>
				))}
				{Array.from({ length: offset }, (_, i) => (
					<span className="calendar-offset" key={'offset' + i} />
				))}
				{Array.from({ length: count }, (_, i) => {
					const day = view.month + '-' + String(i + 1).padStart(2, '0'),
						events = view.events.filter((e) => e.day === day),
						shift = view.shifts.find((s) => s.day === day);
					return (
						<section
							className={
								'calendar-day' +
								(!events.length && !shift ? ' calendar-day--empty' : '') +
								(day === view.today ? ' calendar-day--today' : '')
							}
							key={day}
							aria-label={day}
						>
							<strong>
								{i + 1}
								<small className="calendar-mobile-weekday"> {weekdays[(offset + i) % 7]}</small>
							</strong>
							{shift && <span className={'shift shift--' + shift.kind}>{shiftLabels[shift.kind] ?? shift.kind}</span>}
							{events.map((e) => (
								<div className="event-chip" key={e.uid + ':' + e.day}>
									<strong>{e.title}</strong>
									{e.day >= view.today && (
										<Button
											className="event-check"
											aria-label={(e.status === 'done' ? 'Riapri incontro ' : 'Completa incontro ') + e.title}
											aria-pressed={e.status === 'done'}
											disabled={disabled}
											onClick={() =>
												onSave({
													type: 'event_status',
													requestId: crypto.randomUUID(),
													sourceId: e.id,
													day: e.day,
													status: e.status === 'done' ? 'open' : 'done',
													expectedToken: e.token,
												})
											}
										>
											<Checkmark checked={e.status === 'done'} />
										</Button>
									)}
									{e.startTime && (
										<small>
											{e.startTime}
											{e.endTime ? ' - ' + e.endTime : ''}
										</small>
									)}
								</div>
							))}
						</section>
					);
				})}
			</div>
			{!view.events.length && !view.shifts.length && <p className="muted">Nessun incontro o turno nel mese.</p>}
		</Panel>
	);
}
