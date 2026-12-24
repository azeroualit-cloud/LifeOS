import type { PersonalType, PersonalValue } from './api';
export function PersonalFields({
	type,
	values,
	onChange,
	disabled,
}: {
	type: PersonalType | undefined;
	values: Record<string, PersonalValue>;
	onChange: (id: string, value: PersonalValue | undefined) => void;
	disabled: boolean;
}) {
	const fields = Array.isArray(type?.fields) ? type.fields.filter((f) => f && typeof f.id === 'string' && typeof f.name === 'string') : [];
	return (
		<>
			{fields.map((f) => {
				const value = values[f.id],
					options = Array.isArray(f.options) ? f.options : [],
					label = f.unit ? f.name + ' (' + f.unit + ')' : f.name;
				if (f.kind === 'bool')
					return (
						<label key={f.id} className="check">
							<input type="checkbox" checked={value === true} onChange={(e) => onChange(f.id, e.target.checked)} disabled={disabled} />
							{label}
						</label>
					);
				if (f.kind === 'multi')
					return (
						<fieldset key={f.id}>
							<legend>{label}</legend>
							{options.map((o) => (
								<label key={o} className="check">
									<input
										type="checkbox"
										checked={Array.isArray(value) && value.includes(o)}
										onChange={(e) =>
											onChange(
												f.id,
												e.target.checked
													? [...(Array.isArray(value) ? value : []), o]
													: (Array.isArray(value) ? value : []).filter((v) => v !== o),
											)
										}
										disabled={disabled}
									/>
									{o}
								</label>
							))}
						</fieldset>
					);
				if (f.kind === 'choice')
					return (
						<label key={f.id}>
							{label}
							<select
								aria-label={label}
								value={typeof value === 'string' ? value : ''}
								onChange={(e) => onChange(f.id, e.target.value || undefined)}
								disabled={disabled}
							>
								<option value="">Nessuno</option>
								{options.map((o) => (
									<option key={o}>{o}</option>
								))}
							</select>
						</label>
					);
				if (['number', 'duration', 'rating'].includes(f.kind))
					return (
						<label key={f.id}>
							{label}
							<input
								type="number"
								step={f.kind === 'rating' ? 1 : 'any'}
								value={typeof value === 'number' ? value : ''}
								onChange={(e) => onChange(f.id, e.target.value === '' ? undefined : Number(e.target.value))}
								disabled={disabled}
							/>
						</label>
					);
				return (
					<label key={f.id}>
						{label}
						<input
							value={typeof value === 'string' ? value : ''}
							maxLength={400}
							onChange={(e) => onChange(f.id, e.target.value || undefined)}
							disabled={disabled}
						/>
					</label>
				);
			})}
		</>
	);
}
