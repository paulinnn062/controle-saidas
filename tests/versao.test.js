import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { APP_VERSION } from '../js/version.js';

const ler = (arquivo) => readFileSync(new URL(`../${arquivo}`, import.meta.url), 'utf8');
const existe = (arquivo) => existsSync(new URL(`../${arquivo}`, import.meta.url));
const listar = (pasta) => readdirSync(new URL(`../${pasta}/`, import.meta.url)).map((n) => `${pasta}/${n}`);

const sw = ler('service-worker.js');
const versaoSW = sw.match(/const VERSAO = '([^']+)'/)?.[1];
const arquivosSW = [...sw.match(/const ARQUIVOS = \[([\s\S]*?)\];/)[1].matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]);

describe('versão', () => {
  it('package.json e js/version.js têm a mesma versão', () => {
    expect(JSON.parse(ler('package.json')).version).toBe(APP_VERSION);
  });
  it('CHANGELOG.md tem entrada para a versão atual', () => {
    expect(ler('CHANGELOG.md')).toContain(`## [${APP_VERSION}]`);
  });
  it('a versão do cache do service worker acompanha a do app', () => {
    expect(versaoSW).toBe(APP_VERSION);
  });
});

describe('modo offline (service worker)', () => {
  it('guarda todos os arquivos do app (nenhum esquecido)', () => {
    const necessarios = [
      'index.html', 'manifest.json',
      ...listar('js'), ...listar('css'), ...listar('icons'),
    ];
    for (const arquivo of necessarios) expect(arquivosSW, `faltou ${arquivo} no service-worker.js`).toContain(arquivo);
  });
  it('todos os arquivos listados existem', () => {
    for (const arquivo of arquivosSW.filter(Boolean)) expect(existe(arquivo), `não existe: ${arquivo}`).toBe(true);
  });
  it('não chama skipWaiting sozinho (só quando o usuário pede)', () => {
    const install = sw.match(/addEventListener\('install'[\s\S]*?\n\}\);/)[0];
    expect(install).not.toMatch(/self\.skipWaiting\(\)/);
  });
});

describe('manifest (instalação)', () => {
  const manifest = JSON.parse(ler('manifest.json'));
  it('tem os campos exigidos para instalar no Android', () => {
    expect(manifest).toMatchObject({ name: 'Controle de Saídas', display: 'standalone', start_url: './', scope: './' });
    const tamanhos = manifest.icons.map((i) => i.sizes);
    expect(tamanhos).toContain('192x192');
    expect(tamanhos).toContain('512x512');
    expect(manifest.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  });
  it('os ícones existem', () => {
    for (const i of manifest.icons) expect(existe(i.src), i.src).toBe(true);
  });
});
