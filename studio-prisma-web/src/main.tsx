import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {inject} from '@vercel/analytics';
import App from './CatalogApp.tsx';
import './index.css';
import './lighting.css';

// Vercel Web Analytics for the Vite application that actually serves
// docstream.live. It is a no-op outside Vercel, adds no visible UI and never
// duplicates the Cloudflare beacon that already exists on the site.
inject();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
