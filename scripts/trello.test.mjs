import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findList, LISTS, planCards } from './trello.mjs';

const lists = LISTS.map((name, i) => ({ id: String(i), name }));

test('findList ignores letter case', () => {
  assert.equal(findList(lists, 'in PROGRESS').name, 'In progress');
});

test('findList rejects unknown list', () => {
  assert.throws(() => findList(lists, 'Nope'), /Nie ma listy/);
});

test('planCards puts ready cards that unlock the most first', () => {
  const card = (shortLink, list, deps) => ({ shortLink, list, name: shortLink, desc: `Goal: x\nDepends on: ${deps}\nScope: y` });
  const plan = planCards([
    card('aaaaaaa1', 'Done', 'none'),
    card('aaaaaaa2', 'Backlog', 'none'),
    card('aaaaaaa3', 'Backlog', 'aaaaaaa1 (01)'),
    card('aaaaaaa4', 'Backlog', 'aaaaaaa3 (03)'),
    card('aaaaaaa5', 'Backlog', 'aaaaaaa1 (01), aaaaaaa4 (04)'),
  ]);
  assert.deepEqual(
    plan.map((c) => [c.shortLink, c.missing, c.unlocks]),
    [
      ['aaaaaaa3', [], 2],
      ['aaaaaaa2', [], 0],
      ['aaaaaaa4', ['aaaaaaa3'], 1],
      ['aaaaaaa5', ['aaaaaaa4'], 0],
    ],
  );
});

test('planCards survives a dependency cycle', () => {
  const plan = planCards([
    { shortLink: 'aaaaaaa1', list: 'Backlog', name: 'a', desc: 'Depends on: aaaaaaa2' },
    { shortLink: 'aaaaaaa2', list: 'Backlog', name: 'b', desc: 'Depends on: aaaaaaa1' },
  ]);
  assert.equal(plan.length, 2);
});
