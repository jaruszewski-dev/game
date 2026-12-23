/** Czapa śniegu na górnej krawędzi rodzica (`position: relative`). Sama ozdoba. */
export function SnowCap({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  return <span className="ui-snow-cap" data-size={size} aria-hidden="true" />;
}
