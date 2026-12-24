import React, { useEffect, useMemo, useState } from 'react';
import { Download, Eye, FileText, X } from 'lucide-react';
import { Artifact, KIND_LABEL, formatBytesSafe } from '../types';
import { downloadArtifact } from '../artifacts';
import { Markdown, formatSize, toast } from './common';

const EXT: Record<Artifact['kind'], string> = {
  markdown: 'MD', html: 'HTML', docx: 'DOCX', pptx: 'PPTX', xlsx: 'XLSX', csv: 'CSV', image: 'SVG', text: 'TXT',
};

export function previewable(a: Artifact) {
  return a.status === 'ready' && a.kind !== 'text';
}

export function ArtifactCard({ artifact, onOpen, sourceLabel, onGoToTask }: {
  artifact: Artifact;
  onOpen?: () => void;
  sourceLabel?: string;
  onGoToTask?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      await downloadArtifact(artifact);
    } catch {
      toast(`Could not create ${artifact.name}. Try again.`, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="artifact-card" data-artifact-kind={artifact.kind}>
      <div className={`artifact-icon ${artifact.kind}`} aria-hidden="true">{EXT[artifact.kind]}</div>
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="truncate" style={{ fontWeight: 600 }} title={artifact.name}>{artifact.name}</div>
        <div className="tiny">
          {KIND_LABEL[artifact.kind]} · {formatSize(artifact.sizeBytes)}
          {sourceLabel ? ` · from ${sourceLabel}` : ''}
        </div>
      </div>
      <div className="row" style={{ flexShrink: 0 }}>
        {previewable(artifact) && onOpen && (
          <button className="btn small touch" onClick={onOpen} aria-label={`Preview ${artifact.name}`}>
            <Eye size={16} /> <span className="hide-sm">Open</span>
          </button>
        )}
        <button className="btn small touch" onClick={download} disabled={busy} aria-label={`Download ${artifact.name}`}>
          <Download size={16} /> <span className="hide-sm">{busy ? 'Preparing…' : 'Download'}</span>
        </button>
        {onGoToTask && (
          <button className="btn small ghost" onClick={onGoToTask} aria-label="Go to source task">
            <FileText size={16} />
          </button>
        )}
      </div>
    </div>
  );
}

function Slides({ data }: { data: any }) {
  return (
    <div>
      {(data?.slides ?? []).map((s: any, i: number) => (
        <div key={i} className="slide-preview">
          <div style={{ fontSize: 22, fontWeight: 700 }}>{s.heading}</div>
          <ul>{s.bullets.map((b: string, j: number) => <li key={j}>{b}</li>)}</ul>
        </div>
      ))}
    </div>
  );
}

function Sheet({ rows }: { rows: string[][] }) {
  return (
    <div style={{ overflow: 'auto' }}>
      <table className="sheet-table">
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>{r.map((c, j) => (i === 0 ? <th key={j}>{c}</th> : <td key={j}>{String(c)}</td>))}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PreviewBody({ artifact }: { artifact: Artifact }) {
  switch (artifact.kind) {
    case 'markdown':
      return <Markdown text={artifact.content ?? ''} />;
    case 'html':
      // sandbox="" disables scripts and same-origin access for generated pages.
      return <iframe title={artifact.name} sandbox="" srcDoc={artifact.content} style={{ width: '100%', height: '70vh', border: '1px solid var(--border)', borderRadius: 8, background: '#fff' }} />;
    case 'image':
      return <img alt={artifact.name} src={`data:image/svg+xml;utf8,${encodeURIComponent(artifact.content ?? '')}`} style={{ maxWidth: '100%', background: '#fff', borderRadius: 8 }} />;
    case 'csv': {
      const rows = (artifact.content ?? '').split('\n').map((l) => l.split(',').map((c) => c.replace(/^"|"$/g, '').replace(/""/g, '"')));
      return <Sheet rows={rows} />;
    }
    case 'xlsx':
      return <Sheet rows={artifact.data?.rows ?? []} />;
    case 'pptx':
      return <Slides data={artifact.data} />;
    case 'docx':
      return (
        <div>
          <h2 style={{ marginBottom: 12 }}>{artifact.data?.title}</h2>
          {(artifact.data?.paragraphs ?? []).map((p: any, i: number) => (
            <div key={i} style={{ marginBottom: 12 }}>
              {p.heading && <h3 style={{ marginBottom: 6 }}>{p.heading}</h3>}
              <p>{p.text}</p>
            </div>
          ))}
        </div>
      );
    default:
      return <pre style={{ whiteSpace: 'pre-wrap' }}>{artifact.content}</pre>;
  }
}

export function ArtifactPreview({ artifact, onClose }: { artifact: Artifact; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  const size = useMemo(() => formatBytesSafe(artifact.sizeBytes), [artifact]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal wide" role="dialog" aria-modal="true" aria-label={`Preview of ${artifact.name}`}>
        <div className="row between" style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="truncate" style={{ fontWeight: 600 }}>{artifact.name}</div>
            <div className="tiny">{KIND_LABEL[artifact.kind]} · {size}</div>
          </div>
          <button className="btn small" onClick={() => downloadArtifact(artifact).catch(() => toast('Download failed', 'error'))}>
            <Download size={16} /> Download
          </button>
          <button className="btn icon small" onClick={onClose} aria-label="Close preview"><X size={18} /></button>
        </div>
        <div style={{ overflow: 'auto', padding: 20, flex: 1 }}>
          <PreviewBody artifact={artifact} />
        </div>
      </div>
    </div>
  );
}
