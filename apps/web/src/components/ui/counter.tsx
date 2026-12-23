import { useFormatter } from 'next-intl';
import { Icon, type IconName } from './icon';
import { SnowCap } from './snow-cap';

type CounterProps = {
  icon: IconName;
  label: string;
  value: number;
  /** Gdy podane, licznik pokazuje „value/max”. */
  max?: number;
  error?: boolean;
  disabled?: boolean;
};

/** Licznik z bębenkami jak w starym liczniku prądu. */
export function Counter({
  icon,
  label,
  value,
  max,
  error = false,
  disabled = false,
}: CounterProps) {
  const format = useFormatter();
  const text =
    max === undefined ? format.number(value) : `${format.number(value)}/${format.number(max)}`;
  const characters = [...text];

  return (
    <div
      className="ui-counter"
      data-error={error || undefined}
      data-disabled={disabled || undefined}
    >
      <span className="ui-counter-icon" aria-hidden="true">
        <Icon name={icon} size={30} />
      </span>
      <span className="ui-counter-content">
        <span className="ui-counter-label">{label}</span>
        <span className="sr-only">{text}</span>
        <span className="ui-counter-drums" aria-hidden="true">
          {characters.map((character, index) => (
            // Pozycja liczona od prawej: cyfra jedności zostaje sobą, gdy liczba się wydłuża.
            // Zmiana znaku tworzy nowy element, więc bębenek się obraca.
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: pozycja jest tożsamością bębenka
              key={`${characters.length - index}:${character}`}
              className={/\d/.test(character) ? 'ui-counter-drum' : 'ui-counter-separator'}
            >
              <span>{character}</span>
            </span>
          ))}
        </span>
      </span>
      <SnowCap />
    </div>
  );
}
