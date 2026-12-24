'use client';

import { type CSSProperties, type PointerEvent, useState } from 'react';
import { type Hsv, hexToHsv, hsvToHex, pointToHueSaturation } from './color';
import { RangeField } from './range-field';

type ColorWheelProps = {
  label: string;
  /** `#rrggbb` */
  value: string;
  onChange: (hex: string) => void;
  /** Nazwy suwaków. */
  labels: { hue: string; saturation: string; brightness: string };
  disabled?: boolean;
};

const HUE_TRACK = 'linear-gradient(90deg, red, yellow, lime, cyan, blue, magenta, red)';
const track = (background: string) => ({ '--range-track': background }) as CSSProperties;

/** Koło kolorów dla myszy i trzy suwaki, które robią to samo z klawiatury. */
export function ColorWheel({ label, value, onChange, labels, disabled = false }: ColorWheelProps) {
  // Czerń i szarość nie mają odcienia, więc pamiętamy pełny wybór, a nie sam kolor z `value`.
  const [chosen, setChosen] = useState(() => hexToHsv(value));
  const hsv = hsvToHex(chosen) === value.toLowerCase() ? chosen : hexToHsv(value);
  const { h, s, v } = hsv;

  function change(part: Partial<Hsv>) {
    const next = { ...hsv, ...part };
    setChosen(next);
    onChange(hsvToHex(next));
  }

  function pick({ currentTarget, clientX, clientY }: PointerEvent) {
    const { left, top, width, height } = currentTarget.getBoundingClientRect();
    change(pointToHueSaturation(clientX - left - width / 2, clientY - top - height / 2, width / 2));
  }

  const angle = (h * Math.PI) / 180;
  const ramp = (from: Hsv, to: Hsv) =>
    track(`linear-gradient(90deg, ${hsvToHex(from)}, ${hsvToHex(to)})`);

  return (
    <fieldset className="ui-color-wheel" disabled={disabled}>
      <legend className="ui-field-label">{label}</legend>
      <div className="ui-color-wheel-content">
        <div
          aria-hidden="true"
          className="ui-color-wheel-surface"
          onPointerDown={(event) => {
            if (disabled || event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            pick(event);
          }}
          onPointerMove={(event) => {
            if (!disabled && event.currentTarget.hasPointerCapture(event.pointerId)) pick(event);
          }}
        >
          <span
            className="ui-color-wheel-marker"
            style={{
              left: `${50 + 50 * s * Math.sin(angle)}%`,
              top: `${50 - 50 * s * Math.cos(angle)}%`,
              backgroundColor: value,
            }}
          />
        </div>
        <div className="ui-color-wheel-sliders">
          <RangeField
            label={labels.hue}
            min={0}
            max={359}
            value={Math.round(h) % 360}
            onChange={(event) => change({ h: Number(event.target.value) })}
            style={track(HUE_TRACK)}
          />
          <RangeField
            label={labels.saturation}
            min={0}
            max={100}
            value={Math.round(s * 100)}
            onChange={(event) => change({ s: Number(event.target.value) / 100 })}
            style={ramp({ h, s: 0, v }, { h, s: 1, v })}
          />
          <RangeField
            label={labels.brightness}
            min={0}
            max={100}
            value={Math.round(v * 100)}
            onChange={(event) => change({ v: Number(event.target.value) / 100 })}
            style={ramp({ h, s, v: 0 }, { h, s, v: 1 })}
          />
        </div>
        <span
          className="ui-color-wheel-swatch"
          aria-hidden="true"
          style={{ backgroundColor: value }}
        />
      </div>
    </fieldset>
  );
}
