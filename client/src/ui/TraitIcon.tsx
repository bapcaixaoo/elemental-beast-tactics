import { ALL_TRAITS, type TraitId } from '@ebt/shared';

interface TraitIconProps {
  id: TraitId;
  size?: number;
}

/** Crisp geometric vector emblems for all 7 Origins & 6 Elements (no AI icons / no emoji) */
export function TraitIcon({ id, size = 18 }: TraitIconProps) {
  const color = ALL_TRAITS[id]?.color ?? '#94a3b8';

  const glyph = () => {
    switch (id) {
      case 'dino':
        return <path d="M5 17L7 9l4-4 5 2-2 4h3l-2 4H9l-1 4z" fill={color} />;
      case 'ocean':
        return <path d="M3 13c2.5-3 5-3 7.5 0s5 3 7.5 0v4c-2.5 2-5 2-7.5 0s-5-2-7.5 0zM5 8c2-2 4-2 6 0s4 2 6 0" stroke={color} strokeWidth="2.1" fill="none" strokeLinecap="round" />;
      case 'jungle':
        return <path d="M5 17l2-10 4 4 4-4 2 10-6 2z" fill={color} />;
      case 'butterfly':
        return <path d="M12 12C9 5 4 5 5 11c-2 2 0 7 4 6l3-3 3 3c4 1 6-4 4-6 1-6-4-6-7 1z" fill={color} />;
      case 'sky':
        return <path d="M3 12l9-6 9 6-5 2-4 5-4-5z" fill={color} />;
      case 'plains':
        return <path d="M4 15l3-7 3 2 2-5 2 5 3-2 3 7-3 3H7z" fill={color} />;
      case 'cartoon':
        return <path d="M12 3l2.4 5.6L20 11l-5.6 2.4L12 19l-2.4-5.6L4 11l5.6-2.4z" fill={color} />;
      case 'fire':
        return <path d="M12 3c2 4 6 5.5 6 10a6 6 0 11-12 0c0-3 2-5 3-6 0 2 1.5 2.5 2 1 .5-1.5 1-3 1-5z" fill={color} />;
      case 'ice':
        return <path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9M12 7l2-2m-4 0l2 2m0 10l2 2m-4 0l2-2" stroke={color} strokeWidth="2.1" strokeLinecap="round" />;
      case 'lightning':
        return <path d="M13 2L5 13h6l-1 9 9-11h-6z" fill={color} />;
      case 'poison':
        return <path d="M12 4c5 0 7 5 6 10-1 3-3 5-6 6-3-1-5-3-6-6-1-5 1-10 6-10zm0 5v7" stroke={color} strokeWidth="2" fill={color} fillOpacity="0.28" />;
      case 'shadow':
        return <path d="M15 4a8 8 0 100 16 6.2 6.2 0 110-16z" fill={color} />;
      case 'holy':
        return <g stroke={color} strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="4" fill={color} /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1" /></g>;
    }
  };

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" style={{ display: 'inline-block', flexShrink: 0 }}>
      {glyph()}
    </svg>
  );
}
