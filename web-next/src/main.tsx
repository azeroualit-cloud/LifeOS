import { createRoot } from 'react-dom/client';
import { App } from './App';
import './ui/tokens.css';
import './ui/page-layout.css';
import './ui/field-actions.css';
import './ui/charts.css';
const mount = document.getElementById('root');
if (!mount) throw Error('Missing root');
createRoot(mount).render(<App />);
