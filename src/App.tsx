import { ModelsPage } from './pages/ModelsPage';
import React, { useEffect, useState } from 'react';
import { Menu } from 'lucide-react';
import { useStore } from './store';
import { useOnline, useRoute } from './router';
import { Sidebar } from './components/Sidebar';
import { TaskView } from './components/TaskView';
import { Toaster } from './components/common';
import { TasksPage } from './pages/TasksPage';
import { ProjectsPage, FilesPage, AutomationsPage, ConnectorsPage, SettingsPage } from './pages/Library';

export default function App({ session, onSignOut }: { session?: { displayName: string; email: string }; onSignOut?: () => void }) {
  const route = useRoute();
  const online = useOnline();
  const { state } = useStore();
  const [drawer, setDrawer] = useState(false);
  const [navCollapsed, setNavCollapsed] = useState(false);

  // Apply theme (light / dark / system) through a data attribute and CSS variables.
  useEffect(() => {
    const apply = () => {
      const t = state.settings.theme;
      const dark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    };
    apply();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [state.settings.theme]);

  // Close the drawer when the route changes.
  useEffect(() => setDrawer(false), [route]);

  let page: React.ReactNode;
  switch (route.name) {
    case 'new':
    case 'task':
      page = (
        <TaskView
          taskId={route.name === 'task' ? route.id : undefined}
          online={online}
          navCollapsed={navCollapsed}
          onToggleNav={() => setNavCollapsed((c) => !c)}
          onOpenDrawer={() => setDrawer(true)}
        />
      );
      break;
    case 'tasks':
      page = <TasksPage online={online} />;
      break;
    case 'projects':
      page = <ProjectsPage online={online} />;
      break;
    case 'files':
      page = <FilesPage online={online} />;
      break;
    case 'automations':
      page = <AutomationsPage online={online} />;
      break;
    case 'connectors':
      page = <ConnectorsPage online={online} />;
      break;
    case 'models':
      page = <ModelsPage />;
      break;
    case 'settings':
      page = <SettingsPage />;
      break;
  }

  const showNav = !navCollapsed;
  // Home and task routes share one unified workspace (browser, chat, composer).
  const isTask = route.name === 'task' || route.name === 'new';

  return (
    <div className={`shell ${showNav ? '' : 'nav-collapsed'} ${drawer ? 'drawer-open' : ''}`}>
      {drawer && <div className="scrim" onClick={() => setDrawer(false)} aria-hidden="true" />}
      <div className={drawer ? 'sidebar open' : 'sidebar'} style={{ display: undefined }}>
        <Sidebar route={route} onNavigate={() => setDrawer(false)} onSignOut={onSignOut} />
      </div>
      {!isTask && (
        <div className="main">
          <header className="topbar">
            <button className="btn icon touch ghost menu-btn" onClick={() => setDrawer(true)} aria-label="Open navigation">
              <Menu size={18} />
            </button>
            <button className="btn icon touch ghost hide-sm" onClick={() => setNavCollapsed((c) => !c)} aria-label={showNav ? 'Collapse navigation' : 'Expand navigation'}>
              <Menu size={18} />
            </button>
            <div className="grow" />
          </header>
          {!online && (
            <div className="offline-banner" role="status">You're offline. Changes are saved on this device.</div>
          )}
          {page}
        </div>
      )}
      {isTask && page}
      <Toaster />
    </div>
  );
}
