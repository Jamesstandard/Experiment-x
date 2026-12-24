import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { StoreProvider } from './store';
import { AuthGate } from './auth/AuthGate';
import './styles.css';

// Service worker: production builds only, so development HMR is never cached.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AuthGate>
      {(session, signOut) => (
        <StoreProvider>
          <App session={session} onSignOut={signOut} />
        </StoreProvider>
      )}
    </AuthGate>
  </React.StrictMode>,
);
