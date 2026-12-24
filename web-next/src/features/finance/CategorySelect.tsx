import type { Summary } from './report-types';
export function CategorySelect({
	catalog,
	value,
	onChange,
	all = true,
}: {
	catalog: Summary;
	value: string;
	onChange: (v: string) => void;
	all?: boolean;
}) {
	return (
		<>
			<label htmlFor="finance-category-filter">Categoria</label>
			<select id="finance-category-filter" value={value} onChange={(e) => onChange(e.target.value)}>
				{all && <option value="">Tutte</option>}
				{!all && !value && <option value="">Scegli categoria</option>}
				{catalog.groups.map((g) => (
					<optgroup key={g.id} label={g.name}>
						{catalog.categories
							.filter((c) => c.groupId === g.id)
							.map((c) => (
								<option key={c.id} value={c.id}>
									{c.name}
									{c.archived ? ' (archiviata)' : ''}
								</option>
							))}
					</optgroup>
				))}
			</select>
		</>
	);
}
