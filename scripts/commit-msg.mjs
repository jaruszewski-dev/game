#!/usr/bin/env node
// Sprawdza tematy commitów i tytuł PR (Conventional Commits).
import { pathToFileURL } from 'node:url';

export const PATTERN =
  /^(feat|fix|docs|test|refactor|perf|style|build|ci|chore|revert)(\([a-z0-9-]+\))?!?: \S.*$/u;

export const isValid = (subject) => subject.length <= 72 && PATTERN.test(subject);

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const bad = process.argv
    .slice(2)
    .flatMap((arg) => arg.split('\n'))
    .filter((subject) => subject && !isValid(subject));
  if (bad.length) {
    console.error(`Niezgodne z konwencją (docs/factory/README.md):\n${bad.join('\n')}`);
    process.exitCode = 1;
  }
}
