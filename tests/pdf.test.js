import { describe, it, expect } from 'vitest';
import {
  montarPdfSaidas, paraWinAnsi, quebrarLinhas, larguraTexto, distribuirFotos, nomeDoPdf, PAGINA,
} from '../js/pdf.js';

const latin1 = (u8) => Array.from(u8, (b) => String.fromCharCode(b)).join('');
const foto = (largura = 1280, altura = 960) => ({ bytes: new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]), largura, altura });
const pedido = (cliente, nFotos = 1, descricao = 'Caixa com 3 peças') => ({
  cliente, descricao, criadoEm: '2026-12-08T17:30:00.000Z', fotos: Array.from({ length: nFotos }, () => foto()),
});

function verificarEstrutura(texto) {
  expect(texto.startsWith('%PDF-1.4')).toBe(true);
  expect(texto.trimEnd().endsWith('%%EOF')).toBe(true);
  // Cada entrada da tabela xref aponta para o início do objeto certo.
  const inicio = Number(/startxref\n(\d+)/.exec(texto)[1]);
  expect(texto.slice(inicio, inicio + 4)).toBe('xref');
  const [, total] = /xref\n0 (\d+)/.exec(texto);
  const entradas = texto.slice(inicio).split('\n').slice(3, 2 + Number(total));
  entradas.forEach((linha, i) => {
    const off = Number(linha.slice(0, 10));
    expect(texto.slice(off, off + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`);
  });
  // O /Length de cada fluxo bate com o tamanho real.
  for (const m of texto.matchAll(/\/Length (\d+) >>\nstream\n/g)) {
    const fim = m.index + m[0].length + Number(m[1]);
    expect(texto.slice(fim, fim + 10)).toBe('\nendstream');
  }
}

describe('PDF das saídas', () => {
  it('um pedido: sem capa, com cliente, descrição e foto', () => {
    const t = latin1(montarPdfSaidas([pedido('Loja Exemplo Ltda', 1)], { geradoEm: '2026-12-08T18:00:00.000Z' }));
    verificarEstrutura(t);
    expect(t).toContain('/Count 1');
    expect(t).toContain('(Loja Exemplo Ltda) Tj');
    expect(t).toContain(paraWinAnsi('(Caixa com 3 peças) Tj'));
    expect(t).toContain('/Filter /DCTDecode');
    expect(t).toContain('/Im0 Do');
    expect(t).not.toContain('Saídas pendentes');
  });

  it('vários pedidos: capa com a lista e uma página por pedido', () => {
    const t = latin1(montarPdfSaidas([pedido('Cliente A', 2), pedido('Cliente B', 0, '')]));
    verificarEstrutura(t);
    expect(t).toContain('/Count 3');
    expect(t).toContain(paraWinAnsi('(Saídas pendentes) Tj'));
    expect(t).toContain('(1. Cliente A) Tj');
    expect(t).toContain(paraWinAnsi('(PEDIDO 2 DE 2) Tj'));
    expect(t).toContain(paraWinAnsi('(Sem descrição) Tj'));
    expect(t).toContain(paraWinAnsi('página 2'));
    expect(t.match(/\/Subtype \/Image/g)).toHaveLength(2);
  });

  it('muitas fotos continuam em outras páginas', () => {
    const t = latin1(montarPdfSaidas([pedido('Cliente C', 9)]));
    verificarEstrutura(t);
    expect(Number(/\/Count (\d+)/.exec(t)[1])).toBeGreaterThan(1);
    expect(t).toContain(paraWinAnsi('(Cliente C \\(continuação\\)) Tj'));
    expect(t.match(/\/Subtype \/Image/g)).toHaveLength(9);
  });

  it('mostra o número curto na capa e no título do pedido', () => {
    const t = latin1(montarPdfSaidas([{ ...pedido('Cliente A'), numero: 14 }, { ...pedido('Cliente B'), numero: 7 }]));
    expect(t).toContain('(#014 Cliente A) Tj');
    expect(t).toContain(paraWinAnsi('(#007 · Cliente B) Tj'));
  });

  it('recusa lista vazia', () => {
    expect(() => montarPdfSaidas([])).toThrow();
  });
});

describe('texto do PDF', () => {
  it('converte acentos para WinAnsi e troca o que não existe', () => {
    expect(paraWinAnsi('Ação é já')).toBe('A\xe7\xe3o \xe9 j\xe1');
    expect(paraWinAnsi('a — b…')).toBe('a \x97 b\x85');
    expect(paraWinAnsi('caixa 📦')).toBe('caixa ?');
  });
  it('quebra linhas sem passar da largura e respeita parágrafos', () => {
    const linhas = quebrarLinhas('palavra '.repeat(40) + '\nfim', 12, 200);
    expect(linhas.length).toBeGreaterThan(3);
    expect(linhas.at(-1)).toBe('fim');
    for (const l of linhas) expect(larguraTexto(l, 12)).toBeLessThanOrEqual(200);
  });
  it('corta palavra maior que a linha', () => {
    const linhas = quebrarLinhas('x'.repeat(200), 12, 100);
    expect(linhas.join('')).toBe('x'.repeat(200));
    for (const l of linhas) expect(larguraTexto(l, 12)).toBeLessThanOrEqual(100);
  });
});

describe('grade de fotos', () => {
  const area = { x: 40, topo: 600, largura: PAGINA.largura - 80, altura: 560 };
  it('uma foto ocupa a largura toda sem distorcer', () => {
    const { usadas, posicoes } = distribuirFotos([foto(1280, 960)], area);
    expect(usadas).toBe(1);
    expect(posicoes[0].largura).toBeCloseTo(area.largura);
    expect(posicoes[0].largura / posicoes[0].altura).toBeCloseTo(1280 / 960);
  });
  it('várias fotos em 2 colunas, dentro da área', () => {
    const { usadas, posicoes } = distribuirFotos(Array.from({ length: 8 }, () => foto(960, 1280)), area);
    expect(usadas).toBeGreaterThan(1);
    expect(usadas).toBeLessThan(8);
    for (const p of posicoes) {
      expect(p.x).toBeGreaterThanOrEqual(area.x - 0.01);
      expect(p.x + p.largura).toBeLessThanOrEqual(area.x + area.largura + 0.01);
      expect(p.y).toBeGreaterThanOrEqual(area.topo - area.altura - 0.01);
      expect(p.y + p.altura).toBeLessThanOrEqual(area.topo + 0.01);
    }
  });
});

it('nome do arquivo sem dados do cliente', () => {
  expect(nomeDoPdf(new Date(2026, 11, 8, 14, 5))).toBe('saidas-08-12-2026-1405.pdf');
});
