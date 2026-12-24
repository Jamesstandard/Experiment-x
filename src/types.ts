// ── Domain model (spec §11) ────────────────────────────────────────────────

export type TaskStatus =
  | 'queued'
  | 'planning'
  | 'running'
  | 'needs_input'
  | 'completing'
  | 'completed'
  | 'failed'
  | 'stopped';

export type EventType =
  | 'user_message'
  | 'assistant_message'
  | 'status_update'
  | 'plan_update'
  | 'tool_milestone'
  | 'question'
  | 'confirmation'
  | 'artifact'
  | 'browser_task'
  | 'error';

export interface Attachment {
  id: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  kind: 'image' | 'file';
  dataUrl?: string; // for images, used as preview
}

export interface TimelineEvent {
  id: string;
  taskId: string;
  sequence: number;
  type: EventType;
  createdAt: string; // ISO
  payload: Record<string, any>;
}

export type ArtifactKind =
  | 'markdown'
  | 'html'
  | 'docx'
  | 'pptx'
  | 'xlsx'
  | 'csv'
  | 'image'
  | 'text';

export interface Artifact {
  id: string;
  taskId: string;
  name: string;
  kind: ArtifactKind;
  mimeType: string;
  sizeBytes?: number;
  createdAt: string;
  status: 'processing' | 'ready' | 'failed';
  /** Raw content for markdown / html / csv / text / image(svg) artifacts. */
  content?: string;
  /** Structured content for docx / pptx / xlsx artifacts. */
  data?: any;
  deleted?: boolean;
}

export interface Task {
  id: string;
  title: string;
  projectId?: string;
  status: TaskStatus;
  mode: 'chat' | 'agent';
  pinned?: boolean;
  archived?: boolean;
  createdAt: string;
  updatedAt: string;
  parentTaskId?: string;
  lastEventSeq: number;
}

export interface Project {
  id: string;
  name: string;
  description?: string;
  instructions?: string;
  color?: string;
  createdAt: string;
}

export interface Automation {
  id: string;
  name: string;
  trigger: 'schedule' | 'event';
  schedule?: string;
  enabled: boolean;
  createdAt: string;
  lastRunAt?: string;
}

export interface Connector {
  id: string;
  name: string;
  description: string;
  connected: boolean;
  scopes: string[];
  /** Catalog fields (present for catalog connectors). */
  category?: string;
  logo?: string;
  brandHex?: string;
  uid?: string;
  connectorType?: string;
  endpoint?: string;
  catalogStatus?: 'enabled' | 'disabled';
}

export interface Settings {
  displayName: string;
  email: string;
  theme: 'light' | 'dark' | 'system';
  notifications: {
    taskComplete: boolean;
    needsInput: boolean;
    weeklyDigest: boolean;
  };
}

export interface WorkspaceState {
  tasks: Task[];
  events: TimelineEvent[];
  artifacts: Artifact[];
  projects: Project[];
  automations: Automation[];
  connectors: Connector[];
  settings: Settings;
}

// ── Helpers ────────────────────────────────────────────────────────────────

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function timeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  const diff = Date.now() - then;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatBytes(bytes?: number): string {
  if (bytes == null) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function isActiveStatus(s: TaskStatus): boolean {
  return s === 'queued' || s === 'planning' || s === 'running' || s === 'completing';
}

export function titleFromPrompt(prompt: string): string {
  const clean = prompt.trim().replace(/\s+/g, ' ');
  if (clean.length <= 48) return clean || 'Untitled task';
  return clean.slice(0, 47).trimEnd() + '…';
}

export function detectKind(name: string): ArtifactKind {
  const n = name.toLowerCase();
  if (n.endsWith('.md') || n.endsWith('.markdown')) return 'markdown';
  if (n.endsWith('.html') || n.endsWith('.htm')) return 'html';
  if (n.endsWith('.docx')) return 'docx';
  if (n.endsWith('.pptx')) return 'pptx';
  if (n.endsWith('.xlsx')) return 'xlsx';
  if (n.endsWith('.csv')) return 'csv';
  if (/\.(png|jpe?g|svg|gif|webp)$/.test(n)) return 'image';
  return 'text';
}

export const KIND_LABEL: Record<ArtifactKind, string> = {
  markdown: 'Document',
  html: 'Web page',
  docx: 'Document',
  pptx: 'Presentation',
  xlsx: 'Spreadsheet',
  csv: 'Data file',
  image: 'Image',
  text: 'Text file',
};

export const KIND_MIME: Record<ArtifactKind, string> = {
  markdown: 'text/markdown',
  html: 'text/html',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv',
  image: 'image/svg+xml',
  text: 'text/plain',
};

export function formatBytesSafe(bytes?: number): string {
  return formatBytes(bytes);
}
