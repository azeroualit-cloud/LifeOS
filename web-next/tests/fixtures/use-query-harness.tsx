import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useQuery } from '../../src/core/useQuery';
const decode = (v: unknown): v is { value: string } => !!v && typeof v === 'object' && 'value' in v && typeof v.value === 'string';
function Probe() {
	const [key, setKey] = useState('A'),
		[enabled, setEnabled] = useState(true);
	const q = useQuery('/api/query?key=' + key, decode, enabled);
	return (
		<>
			<button onClick={() => setKey('A')}>A</button>
			<button onClick={() => setKey('B')}>B</button>
			<button onClick={() => setEnabled((v) => !v)}>Enable toggle</button>
			<button onClick={q.refresh}>Refresh</button>
			<output id="state">{JSON.stringify(q)}</output>
		</>
	);
}
createRoot(document.getElementById('root')!).render(<Probe />);
