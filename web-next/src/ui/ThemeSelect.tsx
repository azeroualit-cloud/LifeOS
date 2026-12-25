import { useSyncExternalStore } from 'react';
import { readTheme, setTheme, subscribeTheme } from './theme-store';
import './theme.css';

export function ThemeSelect() {
	const { preference, saveFailed } = useSyncExternalStore(subscribeTheme, readTheme);
	return (
		<div className="theme-control">
			<label>
				<span>Tema</span>
				<select
					value={preference}
					onChange={(event) => {
						const next = event.target.value;
						if (next === 'system' || next === 'light' || next === 'dark') setTheme(next);
					}}
				>
					<option value="system">Sistema</option>
					<option value="light">Chiaro</option>
					<option value="dark">Scuro</option>
				</select>
			</label>
			{saveFailed && <small role="status">Preferenza tema non salvata. Vale solo in questa scheda.</small>}
		</div>
	);
}
