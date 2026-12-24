import type { ActivityView } from './api';
import { Panel } from '../../ui/primitives';
const weekdays = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
const shiftLabels: Record<string, string> = { morning: 'Mattina', afternoon: 'Pomeriggio', night: 'Notte', rest: 'Riposo' };
export function MonthGrid({ view }: { view: ActivityView }) {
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
