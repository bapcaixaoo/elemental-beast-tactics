import {
  ICON_DEFS,
  normalizeIconKey,
  type IconKey,
  type IconManifestEntry,
} from '@ebt/shared';

export const ICON_REGISTRY: Record<IconKey, IconManifestEntry> = ICON_DEFS;

export function resolveIcon(key: string): IconManifestEntry {
  return ICON_REGISTRY[normalizeIconKey(key)];
}

export type { IconKey, IconManifestEntry };
