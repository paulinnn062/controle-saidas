import { describe, it, expect } from 'vitest';
import {
  validarDados, normalizar, filtrarPedidos, contarPorStatus, formatarDataHora, formatarNumero, novoId, STATUS,
} from '../js/pedidos.js';

// Dados fictícios — nunca usar clientes reais.
const p = (id, cliente, descricao, status, criadoEm, baixadoEm = null) =>
  ({ id, cliente, descricao, status, criadoEm, baixadoEm, fotoIds: [] });

const LISTA = [
  p('1', 'Cliente Exemplo Ágata', '10 caixas de parafuso', STATUS.PENDENTE, '2026-12-01T10:00:00.000Z'),
  p('2', 'Loja Fictícia Beta', 'Tinta branca 18L', STATUS.PENDENTE, '2026-12-03T10:00:00.000Z'),
  p('3', 'Comércio Teste Gama', 'Cimento e areia', STATUS.BAIXADO, '2026-11-20T10:00:00.000Z', '2026-12-02T10:00:00.000Z'),
  p('4', 'Cliente Exemplo Delta', '', STATUS.BAIXADO, '2026-11-25T10:00:00.000Z', '2026-12-05T10:00:00.000Z'),
];

describe('validarDados', () => {
  it('exige o nome do cliente', () => {
    expect(() => validarDados({ cliente: '   ', descricao: 'x' })).toThrow('Informe o nome do cliente.');
    expect(() => validarDados({})).toThrow();
  });
  it('remove espaços nas pontas e aceita descrição vazia', () => {
    expect(validarDados({ cliente: '  Loja Teste ', descricao: undefined }))
      .toEqual({ cliente: 'Loja Teste', descricao: '' });
  });
});

describe('busca', () => {
  it('normaliza maiúsculas e acentos', () => {
    expect(normalizar('  ÁgUa Fícticia ')).toBe('agua ficticia');
  });
  it('filtra pela aba (status)', () => {
    expect(filtrarPedidos(LISTA, { status: STATUS.PENDENTE }).map((x) => x.id)).toEqual(['2', '1']);
    expect(filtrarPedidos(LISTA, { status: STATUS.BAIXADO }).map((x) => x.id)).toEqual(['4', '3']);
  });
  it('encontra por cliente sem acento e sem diferenciar maiúsculas', () => {
    expect(filtrarPedidos(LISTA, { busca: 'agata' }).map((x) => x.id)).toEqual(['1']);
    expect(filtrarPedidos(LISTA, { busca: 'FICTICIA' }).map((x) => x.id)).toEqual(['2']);
  });
  it('encontra pela descrição', () => {
    expect(filtrarPedidos(LISTA, { busca: 'cimento' }).map((x) => x.id)).toEqual(['3']);
  });
  it('exige todas as palavras (em cliente ou descrição)', () => {
    expect(filtrarPedidos(LISTA, { busca: 'exemplo parafuso' }).map((x) => x.id)).toEqual(['1']);
    expect(filtrarPedidos(LISTA, { busca: 'exemplo cimento' })).toEqual([]);
  });
  it('busca combinada com a aba', () => {
    expect(filtrarPedidos(LISTA, { status: STATUS.PENDENTE, busca: 'exemplo' }).map((x) => x.id)).toEqual(['1']);
  });
  it('busca vazia devolve tudo, do mais recente ao mais antigo', () => {
    expect(filtrarPedidos(LISTA, { busca: '   ' })).toHaveLength(4);
  });
  it('não altera a lista original', () => {
    const copia = structuredClone(LISTA);
    filtrarPedidos(LISTA, { status: STATUS.PENDENTE });
    expect(LISTA).toEqual(copia);
  });
});

describe('outros utilitários', () => {
  it('conta por status', () => {
    expect(contarPorStatus(LISTA)).toEqual({ pendente: 2, baixado: 2 });
  });
  it('formata data/hora no padrão brasileiro', () => {
    const local = new Date(2026, 11, 7, 9, 5); // 07/12/2026 09:05 no fuso local
    expect(formatarDataHora(local.toISOString())).toBe('07/12/2026 09:05');
    expect(formatarDataHora(null)).toBe('—');
    expect(formatarDataHora('invalida')).toBe('—');
  });
  it('gera IDs únicos no formato UUID v4, mesmo sem crypto.randomUUID (HTTP)', () => {
    const formato = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    const original = crypto.randomUUID;
    try {
      Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
      const ids = new Set(Array.from({ length: 200 }, novoId));
      expect(ids.size).toBe(200);
      for (const id of ids) expect(id).toMatch(formato);
    } finally {
      Object.defineProperty(crypto, 'randomUUID', { value: original, configurable: true });
    }
    expect(novoId()).toMatch(formato);
  });
});

describe('número curto', () => {
  it('formata com 3 dígitos e #', () => {
    expect(formatarNumero(14)).toBe('#014');
    expect(formatarNumero(1234)).toBe('#1234');
    expect(formatarNumero(undefined)).toBe('');
    expect(formatarNumero(0)).toBe('');
  });
  it('busca pelo número em qualquer forma', () => {
    const lista = [
      { id: 'a', numero: 14, cliente: 'Cliente A', status: 'pendente', criadoEm: '2026-12-01T10:00:00Z' },
      { id: 'b', numero: 7, cliente: 'Cliente B', status: 'pendente', criadoEm: '2026-12-02T10:00:00Z' },
    ];
    for (const busca of ['14', '#14', '014', '#014']) {
      expect(filtrarPedidos(lista, { busca }).map((p) => p.id)).toEqual(['a']);
    }
  });
});
