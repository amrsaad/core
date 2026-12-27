import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { logStartup, watchRejections } from './lib/startDiag';
import { startServiceWorker } from './lib/appUpdate';
import { startNet } from './lib/net';
import { Preview } from './design/Preview';
import './design/fonts.css';
import './design/tokens.css';
import './components/components.css';
import './components/feed.css';
import './components/sheets.css';
import './components/saved.css';
import './components/settings.css';
import './components/clip.css';
import './components/desk.css';
import './moments/phone/phone.css';
import './components/landscape.css';
import './index.css';

logStartup();
startNet();
startServiceWorker(registerSW);
watchRejections();

const design = new URLSearchParams(location.search).get('design');
createRoot(document.getElementById('root')!).render(<StrictMode>{design ? <Preview which={design} /> : <App />}</StrictMode>);
