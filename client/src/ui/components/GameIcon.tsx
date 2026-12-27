import type { CSSProperties } from 'react';
import { resolveIcon, type IconKey } from '../iconRegistry';

export interface GameIconProps {
  name: IconKey;
  size?: number;
  className?: string;
  tint?: string;
  badge?: boolean;
  invert?: boolean;
  alt?: string;
  style?: CSSProperties;
}

/**
 * Unified 2D icon component backed 100% by real kenney_2D_raw PNG sprites
 * under /assets/ui/kenney2d/{traits,items,ui}/.
 * Fixed dimensions + eager loading prevent CLS; tone-aware badges keep high contrast on light and dark UI.
 */
export function GameIcon({
  name,
  size = 18,
  className,
  tint,
  badge = false,
  invert = false,
  alt = '',
  style,
}: GameIconProps) {
  const entry = resolveIcon(name);
  const useBadge = badge || entry.tone === 'light';

  if (useBadge) {
    const radius = Math.max(4, Math.round(size * 0.24));
    const imgSize = Math.max(10, Math.round(size * 0.76));
    let bg = tint ?? entry.defaultBg ?? '#1e293b';
    let border = '1px solid rgba(15, 23, 42, 0.24)';

    if (entry.tone === 'colored') {
      bg = entry.defaultBg ?? '#1e293b';
      border = `1.5px solid ${tint ?? 'rgba(255, 255, 255, 0.28)'}`;
    } else if (entry.tone === 'outlined') {
      const accent = tint ?? entry.defaultBg ?? '#475569';
      bg = `${accent}26`;
      border = `1.5px solid ${accent}`;
    } else if (entry.tone === 'dark') {
      bg = '#f8fafc';
      border = `1.5px solid ${tint ?? '#94a3b8'}`;
    }

    return (
      <span
        className={`ebt-game-icon-badge${className ? ` ${className}` : ''}`}
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          background: bg,
          border,
          ...style,
        }}
      >
        <img
          src={entry.path}
          width={imgSize}
          height={imgSize}
          alt={alt}
          draggable={false}
          loading="eager"
          decoding="async"
          style={{
            display: 'block',
            width: imgSize,
            height: imgSize,
            objectFit: 'contain',
          }}
        />
      </span>
    );
  }

  return (
    <img
      src={entry.path}
      width={size}
      height={size}
      alt={alt}
      className={className}
      draggable={false}
      loading="eager"
      decoding="async"
      style={{
        display: 'inline-block',
        verticalAlign: 'middle',
        flexShrink: 0,
        width: size,
        height: size,
        objectFit: 'contain',
        filter: invert && entry.tone === 'dark' ? 'brightness(0) invert(1)' : undefined,
        ...style,
      }}
    />
  );
}
