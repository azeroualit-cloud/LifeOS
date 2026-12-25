export const day = '2026-10-15',
	nextDay = '2026-10-16',
	emptyDay = '2026-10-17';
export async function seedNutritionPins(DB) {
	const insert = (id, date, values, name) =>
		DB.prepare(
			'INSERT INTO web_food_diary(id,day,at,name,kcal,protein,carbs,fat,revision,modified,app) VALUES(?,?,?,?,0,0,0,0,1,1,?)',
		).bind(id, date, date + 'T09:00:00Z', name, JSON.stringify({ nutrientValues: values }));
	await DB.batch([
		insert(
			'00000000-0000-4000-8000-000000000381',
			day,
			{
				zinc: { amount: 0 },
				vitaminC: { amount: 5 },
				vitaminA: { amount: 40 },
				vitaminB1: { amount: 0.1 },
				magnesium: { amount: 70 },
				potassium: { amount: 2100 },
				vitaminK1: { amount: 40, estimateSource: 'fixture' },
				vitaminK2: { amount: 30 },
			},
			'Synthetic observation',
		),
		insert('00000000-0000-4000-8000-000000000382', day, { potassium: { amount: 50 } }, 'Synthetic second observation'),
		insert('00000000-0000-4000-8000-000000000383', nextDay, { magnesium: { amount: 350 }, vitaminD: { amount: 15 } }, 'Synthetic next day'),
	]);
}
