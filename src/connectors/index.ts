import { CATALOG } from './catalog';
import type { Connector } from '../types';

/** Catalog connectors as workspace connectors. Connection state starts off for every connector. */
export function catalogConnectors(): Connector[] {
  return CATALOG.map((c) => ({
    id: c.slug,
    name: c.name,
    description: `${c.category}. Connect to ${c.name} to let Astra use it in your tasks.`,
    connected: false,
    scopes: [],
    category: c.category,
    logo: c.logo,
    brandHex: c.brandHex,
    uid: c.uid,
    connectorType: c.type,
    endpoint: c.endpoint === '—' ? undefined : c.endpoint,
    catalogStatus: c.catalogStatus,
  }));
}

/**
 * Brings saved connectors in line with the catalog. Keeps the connected flag for
 * connectors that still exist, adds new catalog entries, and drops the old placeholders.
 */
export function mergeConnectors(existing: Connector[] | undefined): Connector[] {
  const saved = new Map((existing ?? []).map((c) => [c.id, c]));
  return catalogConnectors().map((c) => ({ ...c, connected: saved.get(c.id)?.connected ?? false }));
}
