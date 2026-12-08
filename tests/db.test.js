import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  abrirDB, criarPedido, obterPedido, listarPedidos, atualizarPedido, excluirPedido, DB_VERSAO,
  adicionarFotos, removerFoto, listarFotos, obterMiniaturas, darBaixa, desfazerBaixa,
} from '../js/db.js';

// Foto falsa no formato que comprimirFoto() devolve.
const fotoFalsa = (texto) => ({
  blob: new Blob([`grande-${texto}`], { type: 'image/jpeg' }),
  miniatura: new Blob([`mini-${texto}`], { type: 'image/jpeg' }),
  largura: 1280,
  altura: 960,
});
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
    expect([...db.objectStoreNames].sort()).toEqual(['fotos', 'meta', 'pedidos']);
  });

  it('reabrir o banco mantém os dados', async () => {
    await criarPedido(db, { cliente: 'Cliente Teste Persistente' });
    db.close();
    db = await abrirDB(nomeBanco);
    expect(await listarPedidos(db)).toHaveLength(1);
  });
});

describe('número curto', () => {
  it('numera em sequência a partir de 1', async () => {
    const a = await criarPedido(db, { cliente: 'Cliente Um' });
    const b = await criarPedido(db, { cliente: 'Cliente Dois' });
    expect([a.numero, b.numero]).toEqual([1, 2]);
    expect((await obterPedido(db, b.id)).numero).toBe(2);
  });

  it('não reaproveita o número de um pedido excluído', async () => {
    await criarPedido(db, { cliente: 'Cliente Um' });
    const b = await criarPedido(db, { cliente: 'Cliente Dois' });
    await excluirPedido(db, b.id);
    const c = await criarPedido(db, { cliente: 'Cliente Três' });
    expect(c.numero).toBe(3);
  });

  it('se falhar ao salvar, não gasta o número', async () => {
    await expect(criarPedido(db, { cliente: 'Com foto ruim' }, new Date(), [{ blob: 'x' }])).rejects.toThrow();
    expect((await criarPedido(db, { cliente: 'Cliente Ok' })).numero).toBe(1);
  });

  it('migração da versão 1 numera os pedidos antigos pela data de saída e não perde nada', async () => {
    const nome = `migracao-${++contador}`;
    const v1 = await abrirDB(nome, 1);
    await new Promise((resolve, reject) => {
      const t = v1.transaction(['pedidos', 'fotos'], 'readwrite');
      const base = { descricao: 'Descrição antiga', status: 'pendente', baixadoEm: null, fotoIds: ['f1'] };
      t.objectStore('pedidos').put({ ...base, id: 'b', cliente: 'Cliente Novo', criadoEm: '2026-12-05T10:00:00.000Z', atualizadoEm: '2026-12-05T10:00:00.000Z' });
      t.objectStore('pedidos').put({ ...base, id: 'a', cliente: 'Cliente Antigo', criadoEm: '2026-12-01T10:00:00.000Z', atualizadoEm: '2026-12-01T10:00:00.000Z', status: 'baixado', baixadoEm: '2026-12-02T10:00:00.000Z' });
      t.objectStore('fotos').put({ id: 'f1', pedidoId: 'a', blob: new Blob(['x']), criadoEm: '2026-12-01T10:00:00.000Z' });
      t.oncomplete = resolve;
      t.onerror = () => reject(t.error);
    });
    v1.close();

    const v2 = await abrirDB(nome);
    const antigo = await obterPedido(v2, 'a');
    const novo = await obterPedido(v2, 'b');
    expect(antigo).toMatchObject({ numero: 1, cliente: 'Cliente Antigo', status: 'baixado', baixadoEm: '2026-12-02T10:00:00.000Z', fotoIds: ['f1'] });
    expect(novo).toMatchObject({ numero: 2, cliente: 'Cliente Novo', descricao: 'Descrição antiga' });
    expect(await listarFotos(v2, antigo)).toHaveLength(1);
    expect((await criarPedido(v2, { cliente: 'Depois da migração' })).numero).toBe(3);
    v2.close();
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

  it('exclui também as fotos gravadas pelo app', async () => {
    const a = await criarPedido(db, { cliente: 'Cliente A' }, new Date(), [fotoFalsa('1'), fotoFalsa('2')]);
    expect(await contarFotos()).toBe(2);
    await excluirPedido(db, a.id);
    expect(await contarFotos()).toBe(0);
  });
});

describe('fotos', () => {
  it('salva o pedido junto com as fotos, na ordem', async () => {
    const p = await criarPedido(db, { cliente: 'Cliente Foto' }, new Date(), [fotoFalsa('1'), fotoFalsa('2')]);
    expect(p.fotoIds).toHaveLength(2);
    const fotos = await listarFotos(db, p);
    expect(await Promise.all(fotos.map((f) => f.blob.text()))).toEqual(['grande-1', 'grande-2']);
    expect(fotos.every((f) => f.pedidoId === p.id)).toBe(true);
  });

  it('se falhar ao salvar, não grava nem o pedido nem as fotos', async () => {
    await expect(
      criarPedido(db, { cliente: 'Cliente Z' }, new Date(), [fotoFalsa('1'), { blob: 'não é imagem' }]),
    ).rejects.toThrow('Foto inválida.');
    expect(await listarPedidos(db)).toEqual([]);
    expect(await contarFotos()).toBe(0);
  });

  it('anexa mais fotos depois, no fim da lista', async () => {
    const p = await criarPedido(db, { cliente: 'Cliente Anexo' }, new Date(), [fotoFalsa('1')]);
    const atualizado = await adicionarFotos(db, p.id, [fotoFalsa('2'), fotoFalsa('3')]);
    expect(atualizado.fotoIds).toHaveLength(3);
    expect(atualizado.fotoIds[0]).toBe(p.fotoIds[0]);
    const textos = await Promise.all((await listarFotos(db, atualizado)).map((f) => f.blob.text()));
    expect(textos).toEqual(['grande-1', 'grande-2', 'grande-3']);
  });

  it('anexar em pedido inexistente não grava fotos soltas', async () => {
    await expect(adicionarFotos(db, 'nao-existe', [fotoFalsa('1')])).rejects.toThrow('não encontrado');
    expect(await contarFotos()).toBe(0);
  });

  it('remove uma foto específica', async () => {
    const p = await criarPedido(db, { cliente: 'Cliente Remover' }, new Date(), [fotoFalsa('1'), fotoFalsa('2')]);
    const atualizado = await removerFoto(db, p.id, p.fotoIds[0]);
    expect(atualizado.fotoIds).toEqual([p.fotoIds[1]]);
    expect(await contarFotos()).toBe(1);
  });

  it('miniatura do card vem da primeira foto', async () => {
    const com = await criarPedido(db, { cliente: 'Com foto' }, new Date(), [fotoFalsa('1'), fotoFalsa('2')]);
    const sem = await criarPedido(db, { cliente: 'Sem foto' });
    const mapa = await obterMiniaturas(db, [com, sem]);
    expect(await mapa.get(com.id).text()).toBe('mini-1');
    expect(mapa.has(sem.id)).toBe(false);
  });
});

describe('dar e desfazer baixa', () => {
  it('dá baixa com data/hora e mantém o resto', async () => {
    const p = await criarPedido(db, { cliente: 'Cliente Baixa', descricao: 'x' }, new Date('2026-12-01T10:00:00Z'), [fotoFalsa('1')]);
    const quando = new Date('2026-12-02T15:00:00Z');
    const baixado = await darBaixa(db, p.id, quando);
    expect(baixado).toMatchObject({
      status: STATUS.BAIXADO, baixadoEm: quando.toISOString(),
      cliente: 'Cliente Baixa', criadoEm: p.criadoEm, fotoIds: p.fotoIds,
    });
    expect((await obterPedido(db, p.id)).status).toBe(STATUS.BAIXADO);
  });

  it('não dá baixa duas vezes (mantém a data da primeira)', async () => {
    const p = await criarPedido(db, { cliente: 'Cliente Duas Vezes' });
    const primeira = await darBaixa(db, p.id, new Date('2026-12-02T10:00:00Z'));
    await expect(darBaixa(db, p.id)).rejects.toThrow('já está baixado');
    expect((await obterPedido(db, p.id)).baixadoEm).toBe(primeira.baixadoEm);
  });

  it('desfaz a baixa: volta para pendente e limpa a data', async () => {
    const p = await criarPedido(db, { cliente: 'Cliente Desfazer' });
    await darBaixa(db, p.id);
    const voltou = await desfazerBaixa(db, p.id);
    expect(voltou).toMatchObject({ status: STATUS.PENDENTE, baixadoEm: null });
    expect(await obterPedido(db, p.id)).toMatchObject({ status: STATUS.PENDENTE, baixadoEm: null });
  });

  it('desfazer em pedido pendente avisa e não muda nada', async () => {
    const p = await criarPedido(db, { cliente: 'Cliente Pendente' });
    await expect(desfazerBaixa(db, p.id)).rejects.toThrow('já está pendente');
  });

  it('baixa em pedido inexistente avisa', async () => {
    await expect(darBaixa(db, 'nao-existe')).rejects.toThrow('não encontrado');
  });
});
