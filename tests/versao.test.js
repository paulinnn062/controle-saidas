import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { APP_VERSION } from '../js/version.js';

const ler = (arquivo) => readFileSync(new URL(`../${arquivo}`, import.meta.url), 'utf8');

describe('versão', () => {
  it('package.json e js/version.js têm a mesma versão', () => {
    expect(JSON.parse(ler('package.json')).version).toBe(APP_VERSION);
  });
  it('CHANGELOG.md tem entrada para a versão atual', () => {
    expect(ler('CHANGELOG.md')).toContain(`## [${APP_VERSION}]`);
  });
});
