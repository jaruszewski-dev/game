// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file: string) => readFileSync(join(import.meta.dirname, file), 'utf8');
const css = read('cursors.css').replace(/\/\*[\s\S]*?\*\//g, '');

const variables = new Map(
  [...css.matchAll(/(--[\w-]+)\s*:\s*([^;}]+)/g)].map(([, name = '', value = '']) => [name, value]),
);

/** Wartość po podstawieniu zmiennych, w jednej linii. */
const resolve = (value: string): string =>
  value
    .replace(/var\((--[\w-]+)\)/g, (_, name: string) => {
      const inner = variables.get(name);
      if (inner === undefined) throw new Error(`Brak zmiennej ${name}`);
      return resolve(inner);
    })
    .replace(/\s+/g, ' ')
    .trim();

/** Wszystkie wartości `cursor` z obrazkiem, bez powtórzeń. */
const themed = [
  ...new Set(
    [...css.matchAll(/(?<![\w-])cursor\s*:\s*([^;}]+)/g)]
      .map(([, value = '']) => resolve(value.replace('!important', '')))
      .filter((value) => value.includes('url(')),
  ),
];

describe('kursory w motywie', () => {
  it('każdy ma swój obrazek, punkt trafienia i kursor systemowy w zapasie', () => {
    const parts = themed.map(
      (value) =>
        /^url\(["']?\.\/assets\/cursor-([\w-]+)\.svg["']?\) (\d+) (\d+), ?([\w-]+)$/
          .exec(value)
          ?.slice(1)
          .join(' ') ?? `zły zapis: ${value}`,
    );
    expect(parts.sort()).toEqual([
      'arrow 3 2 default',
      'finger 14 3 pointer',
      'mitten-closed 17 15 grabbing',
      'mitten-half 17 15 grabbing',
      'mitten-open 17 15 grab',
    ]);
  });

  it.each(['arrow', 'finger', 'mitten-open', 'mitten-half', 'mitten-closed'])(
    'obrazek %s ma 32×32 px',
    (name) => {
      const root = /<svg[^>]*>/.exec(read(`assets/cursor-${name}.svg`))?.[0];
      expect(root).toMatch(/\swidth="32"/);
      expect(root).toMatch(/\sheight="32"/);
    },
  );

  it('style komponentów nie zastępują palca kursorem systemowym', () => {
    expect(read('ui.css')).not.toMatch(/cursor\s*:\s*pointer/);
  });

  it.each([
    { type: 'radio', disabled: true, cursor: 'not-allowed' },
    { type: 'checkbox', disabled: true, cursor: 'not-allowed' },
    { type: 'radio', disabled: false, cursor: 'pointer' },
    { type: 'checkbox', disabled: false, cursor: 'pointer' },
  ])(
    'etykieta pola $type (disabled: $disabled) kończy się na $cursor',
    ({ type, disabled, cursor }) => {
      const style = document.createElement('style');
      style.textContent = css;
      const label = document.createElement('label');
      const input = document.createElement('input');
      Object.assign(input, { type, disabled });
      label.append(input);
      document.body.replaceChildren(style, label);

      // Za obrazkiem jest kursor systemowy, a `not-allowed` stoi samo.
      const systemCursor = (element: Element) =>
        getComputedStyle(element).cursor.split(', ').at(-1);
      expect(systemCursor(label)).toBe(cursor);
      expect(systemCursor(input)).toBe(cursor);
    },
  );
});
