export function MonthFilter({ month, onMonthChange }: { month: string; onMonthChange: (month: string) => void }) {
	return (
		<label>
			Mese
			<input
				type="month"
				value={month}
				onChange={(e) => {
					if (e.target.value) onMonthChange(e.target.value);
				}}
			/>
		</label>
	);
}
