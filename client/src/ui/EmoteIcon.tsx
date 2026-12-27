interface EmoteIconProps {
  name: string;
  size?: number;
  className?: string;
  alt?: string;
}

/** Renders a 2D vector icon from kenney_emotes-pack Style 2 (30 synced PNGs) */
export function EmoteIcon({ name, size = 18, className, alt = '' }: EmoteIconProps) {
  const file = name.endsWith('.png') ? name : `${name}.png`;
  return (
    <img
      src={`/assets/ui/emotes/${file}`}
      width={size}
      height={size}
      alt={alt}
      className={className}
      draggable={false}
      style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0, objectFit: 'contain' }}
    />
  );
}
