import { useEffect, useState } from 'react';

// Hash-based routing: deep links and refreshes restore the route without any
// server rewrite rules.
export type Route =
  | { name: 'new' }
  | { name: 'task'; id: string }
  | { name: 'tasks' }
  | { name: 'projects' }
  | { name: 'files' }
  | { name: 'automations' }
  | { name: 'connectors' }
  | { name: 'models' }
  | { name: 'settings' };

export function parseHash(hash: string): Route {
  const h = hash.replace(/^#/, '') || '/';
  const parts = h.split('/').filter(Boolean);
  if (parts.length === 0) return { name: 'new' };
  switch (parts[0]) {
    case 'task':
      return parts[1] ? { name: 'task', id: decodeURIComponent(parts[1]) } : { name: 'tasks' };
    case 'chat':
    case 'new':
      return { name: 'new' };
    case 'tasks':
      return { name: 'tasks' };
    case 'projects':
      return { name: 'projects' };
    case 'files':
      return { name: 'files' };
    case 'automations':
      return { name: 'automations' };
    case 'connectors':
      return { name: 'connectors' };
    case 'models':
      return { name: 'models' };
    case 'settings':
      return { name: 'settings' };
    default:
      return { name: 'new' };
  }
}

export function routeToHash(r: Route): string {
  switch (r.name) {
    case 'new':
      return '#/';
    case 'task':
      return `#/task/${encodeURIComponent(r.id)}`;
    default:
      return `#/${r.name}`;
  }
}

export function navigate(r: Route) {
  window.location.hash = routeToHash(r).slice(1);
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}
