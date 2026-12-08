import { describe, it, expect } from 'vitest';
import { ordenarLentesTraseiras } from '../js/lentes.js';

const cam = (deviceId, label, kind = 'videoinput') => ({ deviceId, label, kind });

describe('escolha da lente traseira', () => {
  it('coloca a principal (menor número camera2) primeiro e ignora a frontal', () => {
    const lista = ordenarLentesTraseiras([
      cam('a', 'camera2 2, facing back'),
      cam('b', 'camera2 1, facing front'),
      cam('c', 'camera2 0, facing back'),
      cam('d', 'camera2 3, facing back'),
      cam('m', 'Microfone', 'audioinput'),
    ]);
    expect(lista.map((d) => d.deviceId)).toEqual(['c', 'a', 'd']);
  });
  it('sem número no nome, mantém a ordem do navegador', () => {
    const lista = ordenarLentesTraseiras([cam('x', 'Back Camera'), cam('y', 'Back Ultra Wide Camera')]);
    expect(lista.map((d) => d.deviceId)).toEqual(['x', 'y']);
  });
  it('sem nomes (câmera não liberada), devolve vazio', () => {
    expect(ordenarLentesTraseiras([cam('x', ''), cam('y', '')])).toEqual([]);
  });
});
