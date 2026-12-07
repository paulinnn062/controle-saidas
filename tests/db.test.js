import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  abrirDB, criarPedido, obterPedido, listarPedidos, atualizarPedido, excluirPedido, DB_VERSAO,
} from '../js/db.js';
import { STATUS } from '../js/pedidos.js';

let db;
let nomeBanco;
let contador = 0;

beforeEach(async () => {
  nomeBanco = `teste-${++contador}`;
  db = await abrirDB(nomeBanco);
});
afterEach(() => db.close());

// Grava uma foto "crua" direto no store, para testar a exclusão em cascata.
function gravarFoto(foto) {
  return new Promise((resolve, reject) => {
    const t = db.transaction('fotos', 'readwrite');
    t.objectStore('fotos').put(foto);
    t.oncomplete = resolve;
    t.onerror = () => reject(t.error);
  });
}
function contarFotos() {
  return new Promise((resolve) => {
    const r = db.transaction('fotos').objectStore('fotos').count();
    r.onsuccess = () => resolve(r.result);
  });
}

describe('banco', () => {
  it('cria os stores na versão atual', () => {
    expect(db.version).toBe(DB_VERSAO);
    expect([...db.objectStoreNames].sort()).toEqual(['fotos', 'pedidos']);
  });

  it('reabrir o banco mantém os dados', async () => {
    await criarPedido(db, { cliente: 'Cliente Teste Persistente' });
    db.close();
    db = await abrirDB(nomeBanco);
    expect(await listarPedidos(db)).toHaveLength(1);
  });
});

describe('salvar', () => {
  it('salva como pendente com data/hora', async () => {
    const agora = new Date('2026-12-07T13:30:00.000Z');
    const novo = await criarPedido(db, { cliente: ' Loja Fictícia ', descricao: ' 3 caixas ' }, agora);
    expect(novo).toMatchObject({
      cliente: 'Loja Fictícia',
      descricao: '3 caixas',
      status: STATUS.PENDENTE,
      criadoEm: agora.toISOString(),
      baixadoEm: null,
      fotoIds: [],
    });
    expect(await obterPedido(db, novo.id)).toEqual(novo);
  });

  it('recusa sem cliente e não grava nada', async () => {
    await expect(criarPedido(db, { cliente: '  ', descricao: 'algo' })).rejects.toThrow('Informe o nome do cliente.');
    expect(await listarPedidos(db)).toEqual([]);
  });

  it('cada pedido tem ID próprio', async () => {
    const a = await criarPedido(db, { cliente: 'Cliente A' });
    const b = await criarPedido(db, { cliente: 'Cliente A' });
    expect(a.id).not.toBe(b.id);
    expect(await listarPedidos(db)).toHaveLength(2);
  });

  it('erro do banco é repassado (para a tela mostrar sem apagar o formulário)', async () => {
    db.close(); // simula banco indisponível
    await expect(criarPedido(db, { cliente: 'Cliente X' })).rejects.toBeTruthy();
    db = await abrirDB(nomeBanco);
  });
});

describe('editar', () => {
  it('atualiza cliente e descrição sem mudar status nem data de saída', async () => {
    const novo = await criarPedido(db, { cliente: 'Nome Errado', descricao: 'a' }, new Date('2026-12-01T10:00:00Z'));
    const depois = new Date('2026-12-02T10:00:00Z');
    const editado = await atualizarPedido(db, novo.id, { cliente: 'Nome Certo', descricao: 'b' }, depois);
    expect(editado).toMatchObject({
      cliente: 'Nome Certo', descricao: 'b', status: STATUS.PENDENTE,
      criadoEm: novo.criadoEm, atualizadoEm: depois.toISOString(),
    });
    expect(await obterPedido(db, novo.id)).toEqual(editado);
  });

  it('recusa cliente vazio na edição', async () => {
    const novo = await criarPedido(db, { cliente: 'Cliente Y' });
    await expect(atualizarPedido(db, novo.id, { cliente: '' })).rejects.toThrow('Informe o nome do cliente.');
    expect((await obterPedido(db, novo.id)).cliente).toBe('Cliente Y');
  });

  it('avisa quando o pedido não existe', async () => {
    await expect(atualizarPedido(db, 'nao-existe', { cliente: 'Z' })).rejects.toThrow('não encontrado');
  });
});

describe('excluir', () => {
  it('remove o pedido e as fotos dele, sem mexer nos outros', async () => {
    const a = await criarPedido(db, { cliente: 'Cliente A' });
    const b = await criarPedido(db, { cliente: 'Cliente B' });
    await gravarFoto({ id: 'f1', pedidoId: a.id });
    await gravarFoto({ id: 'f2', pedidoId: a.id });
    await gravarFoto({ id: 'f3', pedidoId: b.id });

    await excluirPedido(db, a.id);

    expect(await obterPedido(db, a.id)).toBeNull();
    expect(await obterPedido(db, b.id)).not.toBeNull();
    expect(await contarFotos()).toBe(1);
  });

  it('avisa quando o pedido não existe', async () => {
    await expect(excluirPedido(db, 'nao-existe')).rejects.toThrow('não encontrado');
  });
});
