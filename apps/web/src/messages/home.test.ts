import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { messages } from './index';

/** Teksty porównujemy wprost ze specką, żeby nie przepisywać ich drugi raz. */
const spec = readFileSync(
  join(import.meta.dirname, '../../../../docs/specs/06-strona-glowna.md'),
  'utf8',
);

type Pair = [pl: string, en: string];

/** Tytuł i akapity fabuły; złamania wierszy cytatu to spacje. */
function story(language: 'PL' | 'EN'): string[] {
  const match = spec.match(new RegExp(`^${language}, „(.+)”:\\n((?:>.*\\n)+)`, 'm'));
  if (!match?.[1] || !match[2]) throw new Error(`Brak fabuły ${language} w specce`);
  const paragraphs = match[2]
    .replace(/^> ?/gm, '')
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim().replaceAll('\n', ' '));
  return [match[1], ...paragraphs];
}

/** Wiersze tabeli pod nagłówkiem, bez nagłówka tabeli. */
function table(heading: string): string[][] {
  const section = spec.split(`### ${heading}\n`)[1]?.split(/^#/m)[0] ?? '';
  return section
    .split('\n')
    .filter((line) => line.startsWith('|'))
    .slice(2)
    .map((line) =>
      line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim()),
    );
}

const englishStory = story('EN');
const storyPairs = story('PL').map((pl, index): Pair => [pl, englishStory[index] ?? '']);
const stepPairs = table('Jak się gra').map(([, pl = '', en = '']): Pair => [pl, en]);
const questionPairs = table('Pytania i wymagania').flatMap(([question = '', pl = '', en = '']) => [
  question.split(' / ') as Pair,
  [pl, en] satisfies Pair,
]);

function flatten(node: unknown, path = ''): [string, unknown][] {
  if (typeof node !== 'object' || node === null) return [[path, node]];
  return Object.entries(node).flatMap(([key, value]) => flatten(value, `${path}.${key}`));
}

const home = (locale: 'pl' | 'en') =>
  flatten((messages[locale] as Record<string, unknown>).home ?? {});

it('specka daje komplet tekstów', () => {
  expect([storyPairs.length, stepPairs.length, questionPairs.length]).toEqual([4, 4, 10]);
  expect([...storyPairs, ...stepPairs, ...questionPairs].flat().filter((text) => !text)).toEqual(
    [],
  );
});

describe.each([
  ['fabuła', storyPairs],
  ['jak się gra', stepPairs],
])('teksty strony głównej: %s', (_section, pairs) => {
  it.each(pairs)('%s', (pl, en) => {
    const keys = home('pl')
      .filter(([, text]) => text === pl)
      .map(([key]) => key);
    expect(keys).toHaveLength(1);
    expect(Object.fromEntries(home('en'))[keys[0] ?? '']).toBe(en);
  });
});

it.each(['pl', 'en'] as const)('pytań na razie nie ma w tekstach gry (%s)', (locale) => {
  const texts = flatten(messages[locale]).map(([, text]) => String(text));
  const questions = questionPairs.map(([pl, en]) => (locale === 'pl' ? pl : en));
  expect(texts).not.toHaveLength(0);
  expect(texts.filter((text) => questions.some((question) => text.includes(question)))).toEqual([]);
});

it('nazwa gry nie jest wpisana w teksty strony, tylko w common.title', () => {
  // Po polsku „osada” to też zwykłe słowo, po angielsku może być tylko nazwą.
  expect(home('en')).not.toHaveLength(0);
  expect(home('en').filter(([, text]) => String(text).includes(messages.en.common.title))).toEqual(
    [],
  );
});
