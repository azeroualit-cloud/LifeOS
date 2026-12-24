import { useEffect, useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { useCommandMutation } from '../../core/useCommandMutation';
import { Button, Panel } from '../../ui/primitives';
import { Odometer } from '../../ui/Odometer';
import { money } from '../../core/format';
import { formatAmount, todayRome } from '../../core/format';
import { isDashboard, writeHabit, type HabitCommand } from './api';
import './dashboard.css';
function MetricLink({ title, value, href, kind }: { title: string; value: string | null; href: string; kind: string }) {
	return (
		<a className="dashboard-metric" href={href} aria-label={'Apri ' + title} data-dashboard-metric={kind}>
			<small>{title}</small>
			<strong>{value === null ? '—' : <Odometer text={value} />}</strong>
		</a>
	);
}
export default function DashboardPage() {
	const [day, setDay] = useState(todayRome),
		[scope, setScope] = useState<string | null>(null);
	const { data, loading, error, refresh } = useQuery('/api/v2/dashboard?' + new URLSearchParams({ day }), isDashboard);
	useEffect(() => {
		if (data) setScope(data.clientScope);
	}, [data]);
	const { ready, saving, pending, notice, run } = useCommandMutation(writeHabit, refresh, scope, 'habits');
	const blocked = !ready || loading || saving || !!pending || !!error;
	function check(c: HabitCommand) {
		void run(c);
	}
	return (
		<main className="page">
			<header className="page-header">
				<div>
					<p className="eyebrow">LifeOS</p>
					<h1>Dashboard</h1>
					<p className="muted">
						{day === todayRome()
							? 'Oggi'
							: new Intl.DateTimeFormat('it-IT', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z'))}
					</p>
				</div>
				<div className="actions">
					<label>
						Giorno
						<input
							type="date"
							value={day}
							onChange={(e) => {
								if (e.target.value) setDay(e.target.value);
							}}
							disabled={saving || !!pending}
						/>
					</label>
					<Button onClick={refresh} disabled={loading || saving}>
						Aggiorna
					</Button>
				</div>
			</header>
			{loading && <p role="status">Aggiornamento.</p>}
			{error && <p role="alert">{error}</p>}
			{notice && <p role="status">{notice}</p>}
			{pending && (
				<Button disabled={loading || saving} onClick={() => void run()}>
					Riprova
				</Button>
			)}
			{data && (
				<>
					<div className="dashboard-metrics">
						<MetricLink
							title="Budget residuo"
							kind="budget"
							href="#budget"
							value={data.budget?.remainingCents == null ? null : money(data.budget.remainingCents)}
						/>
						<MetricLink
							title="Nutrizione"
							kind="calories"
							href="#nutrition"
							value={data.nutrition?.macros.calories.amount == null ? null : formatAmount(data.nutrition.macros.calories.amount) + ' kcal'}
						/>
						<MetricLink
							title="Attività aperte"
							kind="tasks"
							href="#activities"
							value={data.activities ? String(data.activities.openTasks) : null}
						/>
						<MetricLink
							title="Appuntamenti"
							kind="events"
							href="#calendar"
							value={data.activities ? String(data.activities.events.length) : null}
						/>
					</div>
					{!data.nutrition && <p role="status">Nutrizione non disponibile</p>}
					<div className="dashboard-columns">
						<Panel title="Agenda del giorno">
							{data.activities ? (
								<>
									{data.activities.shift && (
										<p className="muted">
											Turno:{' '}
											{({ morning: 'Mattina', afternoon: 'Pomeriggio', night: 'Notte', rest: 'Riposo' } as Record<string, string>)[
												data.activities.shift
											] ?? data.activities.shift}
										</p>
									)}
									{data.activities.events.length ? (
										data.activities.events.map((e) => (
											<div className="category-row" key={e.uid}>
												<strong>{e.title}</strong>
												<small>
													{e.startTime ?? 'Tutto il giorno'}
													{e.endTime ? ' – ' + e.endTime : ''}
												</small>
											</div>
										))
									) : (
										<p className="muted">Nessun incontro.</p>
									)}
								</>
							) : (
								<p role="status">Agenda non disponibile.</p>
							)}
							<a href="#calendar" className="dashboard-link">
								Apri calendario
							</a>
						</Panel>
						<Panel title="Abitudini">
							{data.habits ? (
								<>
									<p className="muted">
										{data.habits.done} di {data.habits.total} completate
									</p>
									{data.habits.routines.map((h) => (
										<button
											type="button"
											className="habit-row"
											key={h.id}
											aria-label={h.title}
											aria-pressed={h.checked}
											disabled={blocked}
											onClick={() => check({ requestId: crypto.randomUUID(), id: h.id, day, checked: !h.checked, expectedToken: h.token })}
										>
											<span className={'habit-check' + (h.checked ? ' habit-check--drawn' : '')}>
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
											<strong>{h.title}</strong>
										</button>
									))}
									{!data.habits.total && <p className="muted">Nessuna abitudine prevista.</p>}
								</>
							) : (
								<p role="status">Abitudini non disponibili.</p>
							)}
						</Panel>
					</div>
				</>
			)}
		</main>
	);
}
