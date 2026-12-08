import { describe, it, expect } from 'vitest';
import {
  ESCALA_MAX, ESTADO_INICIAL, limitarEscala, zoomNoPonto, limitarPosicao, aplicarPinca,
  alternarToqueDuplo, arredondarFim,
} from '../js/zoom.js';

const FOTO = { largura: 400, altura: 300 };
const AREA = { largura: 400, altura: 800 };

describe('zoom', () => {
  it('limita a escala entre 1 e o máximo', () => {
    expect(limitarEscala(0.3)).toBe(1);
    expect(limitarEscala(2)).toBe(2);
    expect(limitarEscala(50)).toBe(ESCALA_MAX);
  });

  it('zoom no ponto mantém o ponto tocado parado', () => {
    const e = zoomNoPonto(ESTADO_INICIAL, 2, 100, 50);
    // ponto da foto que estava em (100,50) continua em (100,50): (100 - x) / s = 100
    expect((100 - e.x) / e.s).toBeCloseTo(100);
    expect((50 - e.y) / e.s).toBeCloseTo(50);
  });

  it('não deixa a foto sair da tela', () => {
    const e = limitarPosicao({ s: 2, x: 999, y: 999 }, FOTO, AREA);
    expect(e.x).toBe(200); // (400*2 - 400) / 2
    expect(e.y).toBe(0); // 300*2 = 600 cabe em 800 => centralizada
    expect(limitarPosicao({ s: 2, x: -999, y: 0 }, FOTO, AREA).x).toBe(-200);
  });

  it('pinça amplia proporcionalmente à abertura dos dedos e respeita o máximo', () => {
    const m = { x: 0, y: 0 };
    expect(aplicarPinca(ESTADO_INICIAL, 100, 150, m, m).s).toBeCloseTo(1.5);
    expect(aplicarPinca({ s: 2, x: 0, y: 0 }, 100, 50, m, m).s).toBeCloseTo(1);
    expect(aplicarPinca(ESTADO_INICIAL, 100, 10000, m, m).s).toBe(ESCALA_MAX);
  });

  it('pinça permite diminuir só um pouco (zoom intermediário)', () => {
    const m = { x: 0, y: 0 };
    expect(aplicarPinca({ s: 4, x: 0, y: 0 }, 100, 80, m, m).s).toBeCloseTo(3.2);
  });

  it('pinça acompanha o arraste do ponto médio', () => {
    const e = aplicarPinca(ESTADO_INICIAL, 100, 100, { x: 0, y: 0 }, { x: 30, y: -10 });
    expect(e).toEqual({ s: 1, x: 30, y: -10 });
  });

  it('toque duplo amplia e depois volta ao normal', () => {
    const ampliado = alternarToqueDuplo(ESTADO_INICIAL, 0, 0);
    expect(ampliado.s).toBe(2.5);
    expect(alternarToqueDuplo(ampliado, 0, 0)).toEqual(ESTADO_INICIAL);
  });

  it('escala quase 1 volta ao normal no fim do gesto', () => {
    expect(arredondarFim({ s: 1.03, x: 5, y: 5 })).toEqual(ESTADO_INICIAL);
    expect(arredondarFim({ s: 1.5, x: 5, y: 5 })).toEqual({ s: 1.5, x: 5, y: 5 });
  });
});
