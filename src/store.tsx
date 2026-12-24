import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from 'react';
import {
  Artifact,
  Attachment,
  Automation,
  Connector,
  Project,
  Settings,
  Task,
  TaskStatus,
  TimelineEvent,
  WorkspaceState,
  nowIso,
  uid,
} from './types';
import { catalogConnectors, mergeConnectors } from './connectors';

// ── Actions ────────────────────────────────────────────────────────────────

type Action =
  | { type: 'HYDRATE'; state: WorkspaceState }
  | { type: 'CREATE_TASK'; task: Task; event: TimelineEvent }
  | { type: 'ADD_EVENT'; event: TimelineEvent }
  | { type: 'UPDATE_EVENT'; eventId: string; payload: Record<string, any> }
  | { type: 'SET_STATUS'; taskId: string; status: TaskStatus }
  | { type: 'UPDATE_TASK'; taskId: string; patch: Partial<Task> }
  | { type: 'DELETE_TASK'; taskId: string }
  | { type: 'ADD_ARTIFACT'; artifact: Artifact }
  | { type: 'UPDATE_ARTIFACT'; artifactId: string; patch: Partial<Artifact> }
  | { type: 'DELETE_ARTIFACT'; artifactId: string }
  | { type: 'ADD_PROJECT'; project: Project }
  | { type: 'UPDATE_PROJECT'; projectId: string; patch: Partial<Project> }
  | { type: 'DELETE_PROJECT'; projectId: string }
  | { type: 'ADD_AUTOMATION'; automation: Automation }
  | { type: 'UPDATE_AUTOMATION'; automationId: string; patch: Partial<Automation> }
  | { type: 'DELETE_AUTOMATION'; automationId: string }
  | { type: 'SET_CONNECTOR'; connectorId: string; connected: boolean }
  | { type: 'SET_SETTINGS'; patch: Partial<Settings> }
  | { type: 'RESET_ALL'; state: WorkspaceState };

function reducer(state: WorkspaceState, action: Action): WorkspaceState {
  switch (action.type) {
    case 'HYDRATE':
    case 'RESET_ALL':
      return action.state;
    case 'CREATE_TASK':
      return {
        ...state,
        tasks: [action.task, ...state.tasks],
        events: [...state.events, action.event],
      };
    case 'ADD_EVENT': {
      const taskId = action.event.taskId;
      return {
        ...state,
        events: [...state.events, action.event],
        tasks: state.tasks.map((t) =>
          t.id === taskId
            ? { ...t, updatedAt: nowIso(), lastEventSeq: action.event.sequence }
            : t,
        ),
      };
    }
    case 'UPDATE_EVENT':
      return {
        ...state,
        events: state.events.map((e) =>
          e.id === action.eventId ? { ...e, payload: { ...e.payload, ...action.payload } } : e,
        ),
      };
    case 'SET_STATUS':
      return {
        ...state,
        tasks: state.tasks.map((t) =>
          t.id === action.taskId ? { ...t, status: action.status, updatedAt: nowIso() } : t,
        ),
      };
    case 'UPDATE_TASK':
      return {
        ...state,
        tasks: state.tasks.map((t) =>
          t.id === action.taskId ? { ...t, ...action.patch, updatedAt: nowIso() } : t,
        ),
      };
    case 'DELETE_TASK':
      return {
        ...state,
        tasks: state.tasks.filter((t) => t.id !== action.taskId),
        events: state.events.filter((e) => e.taskId !== action.taskId),
        artifacts: state.artifacts.filter((a) => a.taskId !== action.taskId),
      };
    case 'ADD_ARTIFACT':
      return { ...state, artifacts: [...state.artifacts, action.artifact] };
    case 'UPDATE_ARTIFACT':
      return {
        ...state,
        artifacts: state.artifacts.map((a) =>
          a.id === action.artifactId ? { ...a, ...action.patch } : a,
        ),
      };
    case 'DELETE_ARTIFACT':
      return {
        ...state,
        artifacts: state.artifacts.map((a) =>
          a.id === action.artifactId ? { ...a, deleted: true } : a,
        ),
      };
    case 'ADD_PROJECT':
      return { ...state, projects: [...state.projects, action.project] };
    case 'UPDATE_PROJECT':
      return {
        ...state,
        projects: state.projects.map((p) =>
          p.id === action.projectId ? { ...p, ...action.patch } : p,
        ),
      };
    case 'DELETE_PROJECT':
      return {
        ...state,
        projects: state.projects.filter((p) => p.id !== action.projectId),
        tasks: state.tasks.map((t) =>
          t.projectId === action.projectId ? { ...t, projectId: undefined } : t,
        ),
      };
    case 'ADD_AUTOMATION':
      return { ...state, automations: [...state.automations, action.automation] };
    case 'UPDATE_AUTOMATION':
      return {
        ...state,
        automations: state.automations.map((a) =>
          a.id === action.automationId ? { ...a, ...action.patch } : a,
        ),
      };
    case 'DELETE_AUTOMATION':
      return { ...state, automations: state.automations.filter((a) => a.id !== action.automationId) };
    case 'SET_CONNECTOR':
      return {
        ...state,
        connectors: state.connectors.map((c) =>
          c.id === action.connectorId ? { ...c, connected: action.connected } : c,
        ),
      };
    case 'SET_SETTINGS':
      return { ...state, settings: { ...state.settings, ...action.patch } };
    default:
      return state;
  }
}

// ── Seed data ──────────────────────────────────────────────────────────────

function seedState(): WorkspaceState {
  const t = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
  const projLaunch = uid();
  const projOps = uid();

  const task1 = uid(); // completed research with artifacts
  const task2 = uid(); // needs input
  const task3 = uid(); // completed digest
  const task4 = uid(); // failed

  const ev = (
    taskId: string,
    seq: number,
    type: TimelineEvent['type'],
    createdAt: string,
    payload: Record<string, any>,
  ): TimelineEvent => ({ id: uid(), taskId, sequence: seq, type, createdAt, payload });

  const reportMd = `# Q4 Launch — Landing Page Research

## Summary
Competitor landing pages in the productivity category converge on three patterns: a single outcome-led headline, a 60-second product demo above the fold, and social proof within the first two scrolls.

## Findings
- **Headline pattern:** outcome + timeframe ("Ship your launch in a week") outperformed feature-led copy in 7 of 9 examples reviewed.
- **Proof placement:** logos and one quantified result appeared above the fold in the top quartile of pages.
- **CTA:** one primary CTA, repeated after the demo; secondary CTA limited to "Talk to sales".
- **Pricing transparency:** pages that showed starting price converted better in self-serve segments.

## Recommendation
Lead with the outcome headline, place the demo first, and move pricing to a single line under the CTA. A/B test the proof block against a testimonial-led variant.

## Sources reviewed
1. Linear — homepage
2. Notion — product page
3. Asana — landing page
4. ClickUp — homepage
5. Monday.com — product page
6. Airtable — landing page
`;

  const sheetRows = [
    ['Competitor', 'Headline style', 'Demo above fold', 'Pricing shown', 'CTA count'],
    ['Linear', 'Outcome', 'Yes', 'No', 1],
    ['Notion', 'Feature', 'Yes', 'Yes', 2],
    ['Asana', 'Outcome', 'No', 'No', 1],
    ['ClickUp', 'Feature', 'Yes', 'Yes', 3],
    ['Monday.com', 'Outcome', 'Yes', 'No', 2],
    ['Airtable', 'Outcome', 'Yes', 'Yes', 1],
  ];

  const events: TimelineEvent[] = [
    ev(task1, 1, 'user_message', t(30), {
      text: 'Research competitor landing pages for our Q4 launch and summarize the patterns that convert.',
    }),
    ev(task1, 2, 'plan_update', t(30), {
      steps: [
        { label: 'Identify competitor set', status: 'done' },
        { label: 'Review landing pages', status: 'done' },
        { label: 'Extract conversion patterns', status: 'done' },
        { label: 'Write research report', status: 'done' },
      ],
    }),
    ev(task1, 3, 'tool_milestone', t(30), { label: 'Searched the web for competitor pages', status: 'done' }),
    ev(task1, 4, 'tool_milestone', t(29.9), { label: 'Read 6 landing pages', status: 'done' }),
    ev(task1, 5, 'tool_milestone', t(29.8), { label: 'Synthesized findings', status: 'done' }),
    ev(task1, 6, 'tool_milestone', t(29.7), { label: 'Drafted the report', status: 'done' }),
    ev(task1, 7, 'assistant_message', t(29.6), {
      text: `## Landing page research — complete

I reviewed six competitor landing pages and extracted the patterns that correlate with conversion. The full report and the underlying comparison table are attached below.

### Key takeaways
- **Outcome-led headlines** beat feature-led copy in most examples.
- **Demo above the fold** is the norm in the top quartile.
- **One primary CTA**, repeated after the demo.
- **Pricing transparency** helps self-serve segments.

### Recommendation
Lead with the outcome headline, put the demo first, and A/B test the proof block against a testimonial-led variant.`,
    }),
    ev(task1, 8, 'artifact', t(29.6), { artifactId: 'seed-report' }),
    ev(task1, 9, 'artifact', t(29.6), { artifactId: 'seed-sheet' }),

    ev(task2, 1, 'user_message', t(5), {
      text: 'Draft the investor update deck for Friday.',
    }),
    ev(task2, 2, 'plan_update', t(5), {
      steps: [
        { label: 'Gather Q4 metrics', status: 'done' },
        { label: 'Draft slide outline', status: 'done' },
        { label: 'Build the deck', status: 'current' },
        { label: 'Review and package', status: 'pending' },
      ],
    }),
    ev(task2, 3, 'tool_milestone', t(5), { label: 'Pulled metrics from the data warehouse', status: 'done' }),
    ev(task2, 4, 'question', t(4.8), {
      question: 'Which audience should the deck be tuned for?',
      context: 'This changes the emphasis between growth metrics and the product roadmap.',
      options: ['Existing investors', 'New investors', 'Board of directors'],
      multi: false,
    }),

    ev(task3, 1, 'user_message', t(26), {
      text: 'Summarize this week’s market digest into a short brief.',
    }),
    ev(task3, 2, 'assistant_message', t(25.9), {
      text: `## Weekly market brief

- Equities were flat on the week; tech outperformed by ~2 points.
- Bond yields eased after softer inflation data.
- The dollar weakened slightly against major peers.

Nothing in this week’s data changes the current positioning. Full numbers are in the attached sheet.`,
    }),
    ev(task3, 3, 'artifact', t(25.9), { artifactId: 'seed-digest' }),

    ev(task4, 1, 'user_message', t(50), {
      text: 'Generate a logo concept pack for the rebrand.',
    }),
    ev(task4, 2, 'error', t(49.9), {
      message: 'The image generation service timed out after 120 seconds. No files were produced.',
    }),
  ];

  const artifacts: Artifact[] = [
    {
      id: 'seed-report',
      taskId: task1,
      name: 'Q4 Launch — Landing Page Research.md',
      kind: 'markdown',
      mimeType: 'text/markdown',
      sizeBytes: reportMd.length,
      createdAt: t(29.6),
      status: 'ready',
      content: reportMd,
    },
    {
      id: 'seed-sheet',
      taskId: task1,
      name: 'Competitor comparison.xlsx',
      kind: 'xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      createdAt: t(29.6),
      status: 'ready',
      data: { sheetName: 'Comparison', rows: sheetRows },
    },
    {
      id: 'seed-digest',
      taskId: task3,
      name: 'Weekly market brief.csv',
      kind: 'csv',
      mimeType: 'text/csv',
      createdAt: t(25.9),
      status: 'ready',
      content: 'Index,Weekly change %,YTD %\nS&P 500,+0.4,+12.1\nNasdaq,+2.3,+18.4\nFTSE 100,-0.2,+5.6\nNikkei,+1.1,+9.8\n',
    },
  ];

  const tasks: Task[] = [
    { id: task1, title: 'Research competitor landing pages for our Q4 launch', projectId: projLaunch, status: 'completed', mode: 'agent', createdAt: t(30), updatedAt: t(29.6), lastEventSeq: 9 },
    { id: task2, title: 'Draft the investor update deck for Friday', projectId: projLaunch, status: 'needs_input', mode: 'agent', pinned: true, createdAt: t(5), updatedAt: t(4.8), lastEventSeq: 4 },
    { id: task3, title: 'Summarize this week’s market digest', projectId: projOps, status: 'completed', mode: 'chat', createdAt: t(26), updatedAt: t(25.9), lastEventSeq: 3 },
    { id: task4, title: 'Generate a logo concept pack for the rebrand', status: 'failed', mode: 'agent', createdAt: t(50), updatedAt: t(49.9), lastEventSeq: 2 },
  ];

  const projects: Project[] = [
    { id: projLaunch, name: 'Q4 Launch', description: 'Landing page, deck, and launch assets for the Q4 release.', instructions: 'Use a direct, outcome-led tone. Prefer short sentences.', color: '#5B5CE2', createdAt: t(72) },
    { id: projOps, name: 'Marketing Ops', description: 'Recurring briefs, digests, and reporting.', color: '#248A57', createdAt: t(96) },
  ];

  const automations: Automation[] = [
    { id: uid(), name: 'Weekly market digest', trigger: 'schedule', schedule: 'Every Monday at 08:00', enabled: true, createdAt: t(120), lastRunAt: t(26) },
    { id: uid(), name: 'New file watcher', trigger: 'event', schedule: 'When a file is added to Drive', enabled: false, createdAt: t(80) },
  ];

  const connectors: Connector[] = catalogConnectors();

  const settings: Settings = {
    displayName: 'Adaeze Okafor',
    email: 'adaeze@example.com',
    theme: 'system',
    notifications: { taskComplete: true, needsInput: true, weeklyDigest: false },
  };

  return { tasks, events, artifacts, projects, automations, connectors, settings };
}

// ── Persistence ────────────────────────────────────────────────────────────

const STORAGE_KEY = 'astra-workspace-v1';

function loadState(): WorkspaceState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return seedState();
    const parsed = JSON.parse(raw) as WorkspaceState;
    // Connectors follow the catalog; older saved placeholders are replaced.
    parsed.connectors = mergeConnectors(parsed.connectors);
    // Any task left in an active state when the app closed is marked stopped,
    // preserving completed work (spec §6, "Stopped").
    const active: TaskStatus[] = ['queued', 'planning', 'running', 'needs_input', 'completing'];
    parsed.tasks = parsed.tasks.map((t) =>
      active.includes(t.status) ? { ...t, status: 'stopped' as TaskStatus } : t,
    );
    return parsed;
  } catch {
    return seedState();
  }
}

// ── Context & API ──────────────────────────────────────────────────────────

export interface StoreApi {
  state: WorkspaceState;
  dispatch: React.Dispatch<Action>;
  addEvent: (taskId: string, type: TimelineEvent['type'], payload: Record<string, any>) => TimelineEvent;
  updateEvent: (eventId: string, payload: Record<string, any>) => void;
  setStatus: (taskId: string, status: TaskStatus) => void;
  updateTask: (taskId: string, patch: Partial<Task>) => void;
  createTask: (opts: { title: string; mode: 'chat' | 'agent'; projectId?: string; parentTaskId?: string; prompt?: string; attachments?: Attachment[] }) => Task;
  deleteTask: (taskId: string) => void;
  addArtifact: (artifact: Artifact) => void;
  updateArtifact: (artifactId: string, patch: Partial<Artifact>) => void;
  deleteArtifact: (artifactId: string) => void;
  addProject: (p: Omit<Project, 'id' | 'createdAt'>) => Project;
  updateProject: (projectId: string, patch: Partial<Project>) => void;
  deleteProject: (projectId: string) => void;
  addAutomation: (a: Omit<Automation, 'id' | 'createdAt'>) => Automation;
  updateAutomation: (automationId: string, patch: Partial<Automation>) => void;
  deleteAutomation: (automationId: string) => void;
  setConnector: (connectorId: string, connected: boolean) => void;
  setSettings: (patch: Partial<Settings>) => void;
  resetAll: () => void;
  eventsFor: (taskId: string) => TimelineEvent[];
  artifactsFor: (taskId: string) => Artifact[];
}

const StoreContext = createContext<StoreApi | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, loadState);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const id = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        // storage full — ignore; app keeps working in-memory
      }
    }, 300);
    return () => clearTimeout(id);
  }, [state]);

  const api = useMemo<StoreApi>(() => {
    // Sequence numbers are reserved synchronously so that several events added
    // in the same tick (before React re-renders) never collide.
    const reserved = new Map<string, number>();
    const nextSeq = (taskId: string) => {
      const task = stateRef.current.tasks.find((t) => t.id === taskId);
      const base = Math.max(task?.lastEventSeq ?? 0, reserved.get(taskId) ?? 0) + 1;
      reserved.set(taskId, base);
      return base;
    };
    return {
      state,
      dispatch,
      addEvent: (taskId, type, payload) => {
        const event: TimelineEvent = {
          id: uid(),
          taskId,
          sequence: nextSeq(taskId),
          type,
          createdAt: nowIso(),
          payload,
        };
        dispatch({ type: 'ADD_EVENT', event });
        return event;
      },
      updateEvent: (eventId, payload) => dispatch({ type: 'UPDATE_EVENT', eventId, payload }),
      setStatus: (taskId, status) => dispatch({ type: 'SET_STATUS', taskId, status }),
      updateTask: (taskId, patch) => dispatch({ type: 'UPDATE_TASK', taskId, patch }),
      createTask: ({ title, mode, projectId, parentTaskId, prompt, attachments }) => {
        const task: Task = {
          id: uid(),
          title,
          mode,
          projectId,
          parentTaskId,
          status: 'queued',
          createdAt: nowIso(),
          updatedAt: nowIso(),
          lastEventSeq: 0,
        };
        const event: TimelineEvent = {
          id: uid(),
          taskId: task.id,
          sequence: 1,
          type: 'user_message',
          createdAt: task.createdAt,
          payload: { text: prompt ?? title, attachments: attachments ?? [] },
        };
        task.lastEventSeq = 1;
        dispatch({ type: 'CREATE_TASK', task, event });
        return task;
      },
      deleteTask: (taskId) => dispatch({ type: 'DELETE_TASK', taskId }),
      addArtifact: (artifact) => dispatch({ type: 'ADD_ARTIFACT', artifact }),
      updateArtifact: (artifactId, patch) => dispatch({ type: 'UPDATE_ARTIFACT', artifactId, patch }),
      deleteArtifact: (artifactId) => dispatch({ type: 'DELETE_ARTIFACT', artifactId }),
      addProject: (p) => {
        const project: Project = { ...p, id: uid(), createdAt: nowIso() };
        dispatch({ type: 'ADD_PROJECT', project });
        return project;
      },
      updateProject: (projectId, patch) => dispatch({ type: 'UPDATE_PROJECT', projectId, patch }),
      deleteProject: (projectId) => dispatch({ type: 'DELETE_PROJECT', projectId }),
      addAutomation: (a) => {
        const automation: Automation = { ...a, id: uid(), createdAt: nowIso() };
        dispatch({ type: 'ADD_AUTOMATION', automation });
        return automation;
      },
      updateAutomation: (automationId, patch) => dispatch({ type: 'UPDATE_AUTOMATION', automationId, patch }),
      deleteAutomation: (automationId) => dispatch({ type: 'DELETE_AUTOMATION', automationId }),
      setConnector: (connectorId, connected) => dispatch({ type: 'SET_CONNECTOR', connectorId, connected }),
      setSettings: (patch) => dispatch({ type: 'SET_SETTINGS', patch }),
      resetAll: () => dispatch({ type: 'RESET_ALL', state: seedState() }),
      eventsFor: (taskId) =>
        stateRef.current.events
          .filter((e) => e.taskId === taskId)
          .sort((a, b) => a.sequence - b.sequence),
      artifactsFor: (taskId) =>
        stateRef.current.artifacts.filter((a) => a.taskId === taskId && !a.deleted),
    };
  }, [state]);

  return <StoreContext.Provider value={api}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreApi {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used within StoreProvider');
  return ctx;
}
