import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
// Both fonts are bundled, so they work offline. Latin + Cyrillic only, to stay small.
import '@fontsource/handjet/latin-600.css';
import '@fontsource/handjet/cyrillic-600.css';
import '@fontsource/golos-text/latin-400.css';
import '@fontsource/golos-text/cyrillic-400.css';
import '@fontsource/golos-text/latin-600.css';
import '@fontsource/golos-text/cyrillic-600.css';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
