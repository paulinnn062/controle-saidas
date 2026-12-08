import { describe, it, expect } from 'vitest';
import { calcularDimensoes, LARGURA_MAXIMA, QUALIDADE } from '../js/fotos.js';

describe('compressão de fotos', () => {
  it('segue a regra do projeto: 1920px e JPEG 0.85', () => {
    expect(LARGURA_MAXIMA).toBe(1920);
    expect(QUALIDADE).toBe(0.85);
  });
  it('reduz foto grande mantendo a proporção', () => {
    expect(calcularDimensoes(4000, 3000)).toEqual({ largura: 1920, altura: 1440 });
    expect(calcularDimensoes(3000, 4000)).toEqual({ largura: 1920, altura: 2560 }); // em pé
  });
  it('não aumenta foto pequena', () => {
    expect(calcularDimensoes(800, 600)).toEqual({ largura: 800, altura: 600 });
    expect(calcularDimensoes(1280, 720)).toEqual({ largura: 1280, altura: 720 });
  });
  it('miniatura usa outro limite', () => {
    expect(calcularDimensoes(4000, 3000, 240)).toEqual({ largura: 240, altura: 180 });
  });
  it('recusa tamanho inválido', () => {
    expect(() => calcularDimensoes(0, 100)).toThrow();
  });
});
