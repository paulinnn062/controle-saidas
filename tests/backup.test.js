import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  abrirDB, criarPedido, obterPedido, listarPedidos, listarFotos, atualizarPedido, darBaixa,
} from '../js/db.js';
import {
  gerarBackup, lerBackup, importarBackup, blobParaBase64, base64ParaBlob, nomeDoArquivo, IDENTIFICADOR,
} from '../js/backup.js';
import { STATUS } from '../js/pedidos.js';

// Dados fictícios — nunca usar clientes reais.
const foto = (texto) => ({
  blob: new Blob([`grande-${texto}`], { type: 'image/jpeg' }),
  miniatura: new Blob([`mini-${texto}`], { type: 'image/jpeg' }),
  largura: 1280,
  altura: 960,
});

let contador = 0;
const abertos = [];
async function novoBanco() {
  const db = await abrirDB(`backup-${++contador}`);
  abertos.push(db);
  return db;
}
afterEach(() => { while (abertos.length) abertos.pop().close(); });

/** Gera o backup e devolve os dados como o app leria do arquivo. */
async function exportar(db, agora) {
  const r = await gerarBackup(db, agora);
  return { ...r, dados: await lerBackup(r.blob) };
}

describe('conversão de fotos', () => {
  it('base64 ida e volta preserva os bytes', async () => {
    const bytes = new Uint8Array(100_000).map((_, i) => (i * 7) % 256);
    const volta = base64ParaBlob(await blobParaBase64(new Blob([bytes])), 'image/jpeg');
    expect(new Uint8Array(await volta.arrayBuffer())).toEqual(bytes);
    expect(volta.type).toBe('image/jpeg');
  });
  it('nome do arquivo tem data e hora', () => {
    expect(nomeDoArquivo(new Date(2026, 11, 7, 9, 5))).toBe('saidas-pendentes-2026-12-07-0905.json');
    expect(nomeDoArquivo(new Date(2026, 11, 7, 9, 5), 'txt')).toMatch(/\.txt$/);
  });
});

describe('exportar', () => {
  let db;
  beforeEach(async () => { db = await novoBanco(); });

  it('exporta só os pendentes, com as fotos', async () => {
    const a = await criarPedido(db, { cliente: 'Cliente Pendente A', descricao: 'x' }, new Date('2026-12-01T10:00:00Z'), [foto('a1'), foto('a2')]);
    const b = await criarPedido(db, { cliente: 'Cliente Baixado B' }, new Date('2026-12-02T10:00:00Z'), [foto('b1')]);
    await darBaixa(db, b.id);
    const c = await criarPedido(db, { cliente: 'Cliente Pendente C' }, new Date('2026-12-03T10:00:00Z'));

    const { dados, quantidadePedidos, quantidadeFotos, blob } = await exportar(db, new Date('2026-12-07T12:00:00Z'));

    expect(blob.type).toBe('application/json');
    expect(quantidadePedidos).toBe(2);
    expect(quantidadeFotos).toBe(2);
    expect(dados.app).toBe(IDENTIFICADOR);
    expect(dados.exportadoEm).toBe('2026-12-07T12:00:00.000Z');
    expect(dados.pedidos.map((p) => p.id)).toEqual([a.id, c.id]);
    expect(dados.pedidos.every((p) => p.status === STATUS.PENDENTE)).toBe(true);
    expect(dados.pedidos[0].fotos).toHaveLength(2);
    expect(dados.pedidos[1].fotos).toEqual([]);
  });

  it('não altera nada no app ao exportar', async () => {
    await criarPedido(db, { cliente: 'Cliente Intacto' }, new Date(), [foto('1')]);
    const antes = await listarPedidos(db);
    await gerarBackup(db);
    expect(await listarPedidos(db)).toEqual(antes);
  });

  it('sem pendentes gera arquivo vazio válido', async () => {
    const { dados } = await exportar(db);
    expect(dados.pedidos).toEqual([]);
  });
});

describe('importar', () => {
  it('restaura pedidos e fotos em outro aparelho (banco vazio)', async () => {
    const origem = await novoBanco();
    const p = await criarPedido(origem, { cliente: 'Loja Fictícia Ágata', descricao: '10 caixas' }, new Date('2026-12-01T10:00:00Z'), [foto('1'), foto('2')]);
    const { dados } = await exportar(origem);

    const destino = await novoBanco();
    const resumo = await importarBackup(destino, dados);

    expect(resumo).toEqual({ importados: 1, jaExistiam: 0, invalidos: 0, fotos: 2 });
    const importado = await obterPedido(destino, p.id);
    expect(importado).toMatchObject({
      id: p.id, cliente: 'Loja Fictícia Ágata', descricao: '10 caixas',
      status: STATUS.PENDENTE, criadoEm: p.criadoEm, baixadoEm: null,
    });
    const fotos = await listarFotos(destino, importado);
    expect(await Promise.all(fotos.map((f) => f.blob.text()))).toEqual(['grande-1', 'grande-2']);
    expect(await fotos[0].miniatura.text()).toBe('mini-1');
    expect(fotos.every((f) => f.pedidoId === p.id)).toBe(true);
  });

  it('mantém o número do pedido quando está livre e os próximos continuam dali', async () => {
    const origem = await novoBanco();
    await criarPedido(origem, { cliente: 'Cliente Um' }, new Date('2026-12-01T10:00:00Z'));
    const dois = await criarPedido(origem, { cliente: 'Cliente Dois' }, new Date('2026-12-02T10:00:00Z'));
    const { dados } = await exportar(origem);
    expect(dados.pedidos.map((p) => p.numero)).toEqual([1, 2]);

    const destino = await novoBanco();
    await importarBackup(destino, dados);
    expect((await obterPedido(destino, dois.id)).numero).toBe(2);
    expect((await criarPedido(destino, { cliente: 'Cliente Três' })).numero).toBe(3);
  });

  it('número já usado no aparelho: o importado recebe o próximo livre', async () => {
    const origem = await novoBanco();
    const deFora = await criarPedido(origem, { cliente: 'Cliente de Outro Celular' }); // número 1
    const { dados } = await exportar(origem);

    const destino = await novoBanco();
    const local = await criarPedido(destino, { cliente: 'Cliente Local' }); // também número 1
    await importarBackup(destino, dados);
    expect((await obterPedido(destino, local.id)).numero).toBe(1);
    expect((await obterPedido(destino, deFora.id)).numero).toBe(2);
  });

  it('backup antigo (sem número) recebe números novos na importação', async () => {
    const origem = await novoBanco();
    const p = await criarPedido(origem, { cliente: 'Cliente Antigo' });
    const { dados } = await exportar(origem);
    delete dados.pedidos[0].numero;

    const destino = await novoBanco();
    await criarPedido(destino, { cliente: 'Cliente Local' });
    await importarBackup(destino, dados);
    expect((await obterPedido(destino, p.id)).numero).toBe(2);
  });

  it('importar o mesmo arquivo duas vezes não duplica', async () => {
    const db = await novoBanco();
    await criarPedido(db, { cliente: 'Cliente Repetido' }, new Date(), [foto('1')]);
    const { dados } = await exportar(db);

    const destino = await novoBanco();
    await importarBackup(destino, dados);
    const segunda = await importarBackup(destino, dados);

    expect(segunda).toEqual({ importados: 0, jaExistiam: 1, invalidos: 0, fotos: 0 });
    expect(await listarPedidos(destino)).toHaveLength(1);
  });

  it('não sobrescreve pedido que já existe e foi alterado no app', async () => {
    const db = await novoBanco();
    const p = await criarPedido(db, { cliente: 'Nome Antigo', descricao: 'antes' }, new Date(), [foto('1')]);
    const { dados } = await exportar(db);

    // Depois do backup, o pedido foi editado e baixado no app.
    await atualizarPedido(db, p.id, { cliente: 'Nome Novo', descricao: 'depois' });
    await darBaixa(db, p.id);
    const antes = await obterPedido(db, p.id);

    const resumo = await importarBackup(db, dados);

    expect(resumo.jaExistiam).toBe(1);
    expect(await obterPedido(db, p.id)).toEqual(antes);
    expect((await listarFotos(db, antes))).toHaveLength(1);
  });

  it('mistura: importa os novos e ignora os existentes', async () => {
    const origem = await novoBanco();
    const a = await criarPedido(origem, { cliente: 'Cliente A' });
    await criarPedido(origem, { cliente: 'Cliente B' });
    const { dados } = await exportar(origem);

    const destino = await novoBanco();
    await importarBackup(destino, { ...dados, pedidos: dados.pedidos.filter((x) => x.id === a.id) });
    const resumo = await importarBackup(destino, dados);

    expect(resumo).toMatchObject({ importados: 1, jaExistiam: 1 });
    expect(await listarPedidos(destino)).toHaveLength(2);
  });

  it('ignora pedidos inválidos sem parar a importação', async () => {
    const origem = await novoBanco();
    await criarPedido(origem, { cliente: 'Cliente Válido' });
    const { dados } = await exportar(origem);
    dados.pedidos.push(
      { id: 'x1', cliente: '', status: 'pendente', criadoEm: '2026-12-01T10:00:00Z' },
      { id: 'x2', cliente: 'Sem data', status: 'pendente' },
      { id: 'x3', cliente: 'Foto quebrada', status: 'pendente', criadoEm: '2026-12-01T10:00:00Z', fotos: [{ dados: '%%%não-é-base64' }] },
    );

    const destino = await novoBanco();
    const resumo = await importarBackup(destino, dados);

    expect(resumo).toMatchObject({ importados: 1, invalidos: 3 });
    expect(await listarPedidos(destino)).toHaveLength(1);
  });
});

describe('ler arquivo de backup', () => {
  it('recusa arquivo que não é JSON', async () => {
    await expect(lerBackup('isto não é json')).rejects.toThrow('não é um backup');
  });
  it('recusa JSON de outro app', async () => {
    await expect(lerBackup(JSON.stringify({ pedidos: [] }))).rejects.toThrow('não é um backup');
  });
  it('recusa formato mais novo que o app', async () => {
    await expect(lerBackup(JSON.stringify({ app: IDENTIFICADOR, formato: 99, pedidos: [] })))
      .rejects.toThrow('versão mais nova');
  });
  it('aceita o arquivo mesmo salvo como .txt (texto igual)', async () => {
    const db = await novoBanco();
    await criarPedido(db, { cliente: 'Cliente Txt' });
    const { blob } = await gerarBackup(db);
    const comoTxt = new Blob([await blob.text()], { type: 'text/plain' });
    expect((await lerBackup(comoTxt)).pedidos).toHaveLength(1);
  });
});
