import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './workspace.css';
import './styles/tokens.css';
import './styles/product.css';
import { ToastProvider } from './components/ToastProvider.tsx';
import { AuthGate } from './components/AuthGate.tsx';

createRoot(document.getElementById('root')!).render(<ToastProvider><AuthGate><App /></AuthGate></ToastProvider>);

if (import.meta.env.PROD && 'serviceWorker' in navigator) window.addEventListener('load', () => { void navigator.serviceWorker.register('/sw.js').catch(() => {}); });
