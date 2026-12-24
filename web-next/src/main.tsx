import { createRoot } from 'react-dom/client';
import { CatalogPage } from './features/finance/CatalogPage';
import './ui/tokens.css';
const mount = document.getElementById('root');
if (!mount) throw Error('Missing root');
createRoot(mount).render(<CatalogPage />);
