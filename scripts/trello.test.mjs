import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findList, LISTS } from './trello.mjs';

const lists = LISTS.map((name, i) => ({ id: String(i), name }));

test('findList ignores letter case', () => {
  assert.equal(findList(lists, 'in PROGRESS').name, 'In progress');
});

test('findList rejects unknown list', () => {
  assert.throws(() => findList(lists, 'Nope'), /Nie ma listy/);
});
