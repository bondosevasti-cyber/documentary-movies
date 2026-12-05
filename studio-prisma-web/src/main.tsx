import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import './telemetry/analytics';
import App, {type InitialCatalog} from './CatalogApp.tsx';
const initialCatalog: InitialCatalog | undefined = (() => { try { return JSON.parse(document.getElementById('docstream-catalog')?.textContent || 'null') || undefined; } catch { return undefined; } })();
import './index.css';
import './lighting.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App initialCatalog={initialCatalog} />
  </StrictMode>,
);
