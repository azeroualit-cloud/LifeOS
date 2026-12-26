import { Checkmark } from '../../ui/Checkmark';
import { shiftLabels } from '../../core/shift-labels';
import type { ActivityView, ActivityCommand, Event } from './api';
import { Panel, Button } from '../../ui/primitives';
const weekdays = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

export function MonthGrid({
	view,
	selectedDay,
	disabled,
	mutationDisabled = false,
	onSave,
	onOpen,
	personalDays,
	personalLoading,
	onPersonalRetry,
}: {
	view: ActivityView;
	selectedDay?: string | undefined;
	disabled: boolean;
	mutationDisabled?: boolean;
	onSave: (c: ActivityCommand) => void;
	onOpen: (e: Event) => void;
	personalDays: { day: string; count: number }[] | null;
	personalLoading: boolean;
	onPersonalRetry: () => void;
}) {
	const [y, m] = view.month.split('-').map(Number),
		count = new Date(Date.UTC(y!, m!, 0)).getUTCDate(),
		offset = (new Date(Date.UTC(y!, m! - 1, 1)).getUTCDay() + 6) % 7;
	// Day mode filters ordinary events/turns only. Keep known monthly count-only
	// badges from the existing summary visible outside that ordinary-day filter.
	const otherCountDays =
		selectedDay && personalDays !== null
			? Array.from({ length: count }, (_, i) => {
					const day = view.month + '-' + String(i + 1).padStart(2, '0');
					return { day, count: personalDays.find((p) => p.day === day)?.count ?? 0 };
				}).filter((p) => p.day !== selectedDay && p.count > 0)
			: [];
	return (
		<Panel title={selectedDay ? 'Giorno selezionato' : 'Mese selezionato'}>
			{personalDays === null &&
				(personalLoading ? (
					<p role="status">Caricamento incontri personali.</p>
				) : (
					<div className="actions">
						<p role="alert">Incontri personali non disponibili. Il calendario degli altri incontri e turni resta utilizzabile.</p>
						<Button onClick={onPersonalRetry}>Riprova incontri personali</Button>
					</div>
				))}
			<div className="calendar-grid">
				{!selectedDay &&
					weekdays.map((d) => (
						<span className="calendar-weekday" key={d}>
							{d}
						</span>
					))}
				{!selectedDay && Array.from({ length: offset }, (_, i) => <span className="calendar-offset" key={'offset' + i} />)}
				{Array.from({ length: count }, (_, i) => {
					const day = view.month + '-' + String(i + 1).padStart(2, '0'),
						events = view.events.filter((e) => e.day === day),
						shift = view.shifts.find((s) => s.day === day),
						personalCount = personalDays === null ? null : (personalDays.find((p) => p.day === day)?.count ?? 0);
					if (selectedDay && day !== selectedDay) return null;
					return (
						<section
							className={
								'calendar-day' +
								(!selectedDay && !events.length && !shift && !personalCount ? ' calendar-day--empty' : '') +
								(day === view.today ? ' calendar-day--today' : '')
							}
							key={day}
							aria-label={day}
						>
							<strong>
								{i + 1}
								<small className="calendar-mobile-weekday"> {weekdays[(offset + i) % 7]}</small>
							</strong>
							{shift && (
								<span className={'shift shift--' + shift.kind} data-shift-kind={shift.kind}>
									{shiftLabels[shift.kind] ?? shift.kind}
								</span>
							)}
							{personalCount !== null && personalCount > 0 && (
								<span className="personal-badge">
									{personalCount} {personalCount === 1 ? 'personale' : 'personali'}
								</span>
							)}
							{selectedDay && !events.length && !shift && <p className="muted">Nessun incontro ordinario o turno in questo giorno.</p>}
							{events.map((e) => (
								<div className="event-chip" key={e.uid + ':' + e.day}>
									<Button className="event-title" aria-label={'Apri incontro ' + e.title} disabled={disabled} onClick={() => onOpen(e)}>
										{e.title}
									</Button>
									{e.day >= view.today && (
										<Button
											className="event-check"
											aria-label={(e.status === 'done' ? 'Riapri incontro ' : 'Completa incontro ') + e.title}
											aria-pressed={e.status === 'done'}
											disabled={disabled || mutationDisabled}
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
			{otherCountDays.length > 0 && (
				<section aria-label="Incontri personali nel mese">
					<h3>Incontri personali nel mese</h3>
					<div className="calendar-grid">
						{otherCountDays.map((p) => (
							<section className={'calendar-day' + (p.day === view.today ? ' calendar-day--today' : '')} key={p.day} aria-label={p.day}>
								<strong>
									{Number(p.day.slice(-2))}
									<small className="calendar-mobile-weekday"> {weekdays[(offset + Number(p.day.slice(-2)) - 1) % 7]}</small>
								</strong>
								<span className="personal-badge">
									{p.count} {p.count === 1 ? 'personale' : 'personali'}
								</span>
							</section>
						))}
					</div>
				</section>
			)}
			{!view.events.length && !view.shifts.length && personalDays !== null && !personalDays.some((d) => d.count > 0) && (
				<p className="muted">Nessun incontro o turno nel mese.</p>
			)}
		</Panel>
	);
}
