import { periodHref, useRoutePeriod } from '../../core/routePeriod';
import { useFinancePrivate, usePrivateMoney } from '../../core/finance-privacy';
import { signedValueTone, type ValueTone } from '../../ui/value-tone';
import { Checkmark } from '../../ui/Checkmark';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { useCommandMutation } from '../../core/useCommandMutation';
import { Button, Panel } from '../../ui/primitives';
import { Odometer } from '../../ui/Odometer';
import { formatAmount, todayRome } from '../../core/format';
import { shiftLabels } from '../../core/shift-labels';
import { isDashboard, writeHabit, type HabitCommand } from './api';
import { LayoutGrid, LayoutSettings, useWebLayout, type WebLayout } from '../preferences/WebLayout';
import './dashboard.css';
function DashboardSkeleton({ layout }: { layout: WebLayout }) {
	return (
		<div className="dashboard-skeleton" data-dashboard-skeleton aria-hidden="true">
			<LayoutGrid
				layout={layout}
				group="panels"
				className="dashboard-skeleton-panels"
				profile="panel"
				render={() => (
					<div className="panel dashboard-skeleton-panel">
						<span className="dashboard-skeleton-label" />
						<span className="dashboard-skeleton-body" />
					</div>
				)}
			/>
			<LayoutGrid
				layout={layout}
				group="metrics"
				className="dashboard-skeleton-metrics"
				profile="metric"
				render={() => (
					<div className="dashboard-skeleton-metric">
						<span className="dashboard-skeleton-label" />
						<span className="dashboard-skeleton-value" />
					</div>
				)}
			/>
		</div>
	);
}
function MetricLink({
	title,
	value,
	href,
	kind,
	tone,
}: {
	title: string;
	value: string | null;
	href: string;
	kind: string;
	tone?: ValueTone;
}) {
	return (
		<a className="dashboard-metric" href={href} data-dashboard-metric={kind}>
			<small>{title}</small>
			<strong data-value-tone={tone}>{value === null ? '-' : <Odometer text={value} />}</strong>
		</a>
	);
}
export default function DashboardPage() {
	const layout = useWebLayout('dashboard');
	const money = usePrivateMoney();
	const hidden = useFinancePrivate();
	const periodGuard = useRef(false);
	const [day, setDay] = useRoutePeriod('dashboard', periodGuard);
	const [scope, setScope] = useState<string | null>(null);
	const { data, loading, error, refresh } = useQuery('/api/v2/dashboard?' + new URLSearchParams({ day }), isDashboard);
	const [layoutReady, setLayoutReady] = useState(false);
	useEffect(() => {
		if (data) setScope(data.clientScope);
		if (data || error) setLayoutReady(true);
	}, [data, error]);
	const { ready, saving, pending, notice, noticeTone, run } = useCommandMutation(writeHabit, refresh, scope, 'habits');
	const blocked = !ready || loading || saving || !!pending || !!error;
	periodGuard.current = saving || !!pending;
	function check(c: HabitCommand) {
		void run(c);
	}
	return (
		<main className="page">
			<header className="page-header">
				<div className="dashboard-heading">
					<h1>Dashboard</h1>
					<p className="muted">
						{day === todayRome()
							? 'Oggi'
							: new Intl.DateTimeFormat('it-IT', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z'))}
					</p>
				</div>
				<div className="actions date-header-actions">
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
					<Button onClick={refresh} aria-busy={loading} disabled={loading || saving}>
						Aggiorna
					</Button>
				</div>
			</header>
			{loading && <p role="status">Aggiornamento.</p>}
			{error && <p role="alert">{error}</p>}
			{notice && (
				<p role="status" data-state-tone={noticeTone}>
					{notice}
				</p>
			)}
			{pending && (
				<Button disabled={loading || saving} onClick={() => void run()}>
					Riprova
				</Button>
			)}
			{loading && !data && !error && <DashboardSkeleton layout={layout.layout} />}
			{data && (
				<>
					<LayoutGrid
						layout={layout.layout}
						group="panels"
						className="dashboard-columns"
						profile="panel"
						render={(id) =>
							id === 'agenda' ? (
								<Panel title="Agenda del giorno">
									{data.activities ? (
										<>
											{data.activities.shift && (
												<p className="muted">
													Turno:{' '}
													<span className="dashboard-shift" data-shift-kind={data.activities.shift}>
														{shiftLabels[data.activities.shift] ?? data.activities.shift}
													</span>
												</p>
											)}
											{data.activities.events.length ? (
												<ul className="dashboard-agenda-list">
													{data.activities.events.map((e) => (
														<li className="category-row" key={e.uid}>
															<strong>{e.title}</strong>
															<small>
																{e.startTime ?? 'Tutto il giorno'}
																{e.endTime ? ' - ' + e.endTime : ''}
															</small>
														</li>
													))}
												</ul>
											) : (
												<p className="muted">Nessun incontro.</p>
											)}
										</>
									) : (
										<p role="status">Agenda non disponibile.</p>
									)}
									<a href={periodHref('calendar', data.day.slice(0, 7))} className="dashboard-link">
										Apri calendario
									</a>
								</Panel>
							) : id === 'habits' ? (
								<Panel title="Abitudini">
									{data.habits ? (
										<>
											<p className="muted">
												{data.habits.done} di {data.habits.total} completate{' '}
												{data.habits.day !== day ? ' · giorno abitudini ' + data.habits.day : ''}
											</p>
											{data.habits.total > 0 && (
												<progress
													className="habit-progress"
													aria-label="Abitudini completate"
													value={data.habits.done}
													max={data.habits.total}
												/>
											)}
											{data.habits.routines.map((h) => (
												<button
													type="button"
													className="habit-row"
													key={h.id}
													aria-label={h.title}
													aria-pressed={h.checked}
													disabled={blocked}
													onClick={() =>
														check({
															requestId: crypto.randomUUID(),
															id: h.id,
															day: data.habits!.day,
															checked: !h.checked,
															expectedToken: h.token,
														})
													}
												>
													<Checkmark checked={h.checked} />
													<strong>{h.title}</strong>
												</button>
											))}
											{!data.habits.total && <p className="muted">Nessuna abitudine prevista.</p>}
										</>
									) : (
										<p role="status">Abitudini non disponibili.</p>
									)}
								</Panel>
							) : null
						}
					/>
					<LayoutGrid
						layout={layout.layout}
						group="metrics"
						className="dashboard-metrics"
						profile="metric"
						render={(id) => {
							const items = {
								budget: (
									<MetricLink
										title="Budget residuo (mese)"
										kind="budget"
										tone={signedValueTone(data.budget?.remainingCents ?? null, data.budget?.complete === true, hidden)}
										href={periodHref('budget', data.day.slice(0, 7))}
										value={data.budget?.remainingCents == null ? null : money(data.budget.remainingCents)}
									/>
								),
								calories: (
									<MetricLink
										title="Nutrizione"
										kind="calories"
										href={periodHref('nutrition', data.day)}
										value={
											data.nutrition?.macros.calories.amount == null ? null : formatAmount(data.nutrition.macros.calories.amount) + ' kcal'
										}
									/>
								),
								tasks: (
									<MetricLink
										title="Attività aperte (totale)"
										kind="tasks"
										href="#activities"
										value={data.activities ? String(data.activities.openTasks) : null}
									/>
								),
								events: (
									<MetricLink
										title="Appuntamenti"
										kind="events"
										href={periodHref('calendar', data.day.slice(0, 7))}
										value={data.activities ? String(data.activities.events.length) : null}
									/>
								),
							};
							return items[id as keyof typeof items] ?? null;
						}}
					/>
					{!layout.layout.groups.metrics?.hidden.includes('calories') && !data.nutrition && <p role="status">Nutrizione non disponibile</p>}
				</>
			)}
			{(layoutReady || data || error) && <LayoutSettings model={layout} disabled={saving || !!pending} />}
		</main>
	);
}
