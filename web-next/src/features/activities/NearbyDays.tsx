const weekday = new Intl.DateTimeFormat('it-IT', { weekday: 'short', timeZone: 'UTC' });
const monthYear = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export function NearbyDays({ day, max, select, disabled }: {
	day: string;
	max: string;
	select: (date: string) => void;
	disabled: boolean;
}) {
	// Keep the selected date in the strip even at the edges of a month.
	const start = Math.max(1, Math.min(Number(day.slice(-2)) - 2, Number(max.slice(-2)) - 4));
	return (
		<div className="nearby-days" role="group" aria-label="Giorni vicini">
			{Array.from({ length: 5 }, (_, i) => {
				const iso = day.slice(0, 8) + String(start + i).padStart(2, '0');
				const date = new Date(iso + 'T12:00:00Z');
				return (
					<button key={iso} type="button" disabled={disabled} aria-pressed={iso === day}
						aria-label={`${weekday.format(date)} ${start + i} ${monthYear.format(date)}`} onClick={() => select(iso)}>
						<span>{weekday.format(date)}</span>{' '}
						<strong>{start + i}</strong>
					</button>
				);
			})}
		</div>
	);
}
