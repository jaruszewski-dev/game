import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isValid } from './commit-msg.mjs';

test('accepts conventional subjects', () => {
  assert.ok(isValid('feat(web): dodaj kreator postaci'));
  assert.ok(isValid('chore: aktualizuj zależności'));
});

test('rejects other subjects', () => {
  assert.ok(!isValid('Dodaj kreator postaci'));
  assert.ok(!isValid('feature: coś'));
  assert.ok(!isValid(`fix: ${'a'.repeat(80)}`));
});
