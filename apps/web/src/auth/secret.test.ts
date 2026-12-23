import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkSecret } from './secret';

const example = readFileSync(join(import.meta.dirname, '../../../../.env.example'), 'utf8');
const placeholder = /^BETTER_AUTH_SECRET=(.*)$/m.exec(example)?.[1] ?? '';

describe('checkSecret', () => {
  it('wymaga 32 znaków i nie pokazuje sekretu w błędzie', () => {
    const short = 'x'.repeat(31);
    expect(() => checkSecret(short, 'http://localhost:3000')).toThrow('BETTER_AUTH_SECRET');
    expect(() => checkSecret(short, 'http://localhost:3000')).not.toThrow(short);
    expect(checkSecret(`${short}x`, 'https://osada.example')).toBe(`${short}x`);
  });

  it.each(['http://localhost:3000', 'http://127.0.0.1:3105'])(
    'wartość z .env.example działa pod %s',
    (url) => {
      expect(checkSecret(placeholder, url)).toBe(placeholder);
    },
  );

  it.each([
    'https://osada.example',
    'http://192.168.0.10:3000',
    'https://localhost.osada.example',
    'https://osada.example/localhost',
    'https://localhost@osada.example',
  ])('wartość z .env.example nie działa pod %s', (url) => {
    expect(() => checkSecret(placeholder, url)).toThrow('BETTER_AUTH_SECRET');
  });

  it('odrzuca niepoprawny adres', () => {
    expect(() => checkSecret('x'.repeat(32), 'localhost')).toThrow('BETTER_AUTH_URL');
  });
});
