import { Checkmark } from '../../ui/Checkmark';
import { shiftLabels } from './ShiftEditor';
import type { ActivityView, ActivityCommand, Event } from './api';
import { Panel, Button } from '../../ui/primitives';
const weekdays = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

export function MonthGrid({
	view,
	disabled,
	onSave,
	onOpen,
	personalDays,
	personalLoading,
	onPersonalRetry,
}: {
	view: ActivityView;
	disabled: boolean;
	onSave: (c: ActivityCommand) => void;
	onOpen: (e: Event) => void;
	personalDays: { day: string; count: number }[] | null;
	personalLoading: boolean;
	onPersonalRetry: () => void;
}) {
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
						shift = view.shifts.find((s) => s.day === day),
						personalCount = personalDays === null ? null : (personalDays.find((p) => p.day === day)?.count ?? 0);
					return (
						<section
							className={
								'calendar-day' +
								(!events.length && !shift && !personalCount ? ' calendar-day--empty' : '') +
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
							{personalCount !== null && personalCount > 0 && (
								<span className="personal-badge">
									{personalCount} {personalCount === 1 ? 'personale' : 'personali'}
								</span>
							)}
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
			{personalDays === null &&
				(personalLoading ? (
					<p role="status">Caricamento incontri personali.</p>
				) : (
					<div className="actions">
						<p role="alert">Incontri personali non disponibili. Il calendario degli altri incontri e turni resta utilizzabile.</p>
						<Button onClick={onPersonalRetry}>Riprova incontri personali</Button>
					</div>
				))}
			{!view.events.length && !view.shifts.length && personalDays !== null && !personalDays.some((d) => d.count > 0) && (
				<p className="muted">Nessun incontro o turno nel mese.</p>
			)}
		</Panel>
	);
}
