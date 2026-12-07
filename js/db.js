// Acesso ao IndexedDB. Todas as funções recebem o `db` aberto por abrirDB().
import { STATUS, validarDados, novoId } from './pedidos.js';

export const DB_NOME = 'controle-saidas';
export const DB_VERSAO = 1;

/**
 * Migrações: a chave é a versão do banco que ela cria.
 * REGRA: nunca apagar dados nem editar uma migração já publicada.
 * Para mudar o esquema, aumente DB_VERSAO e adicione a próxima função aqui.
 */
export const MIGRACOES = {
  1(db) {
    const pedidos = db.createObjectStore('pedidos', { keyPath: 'id' });
    pedidos.createIndex('status', 'status');
    pedidos.createIndex('criadoEm', 'criadoEm');
    const fotos = db.createObjectStore('fotos', { keyPath: 'id' });
    fotos.createIndex('pedidoId', 'pedidoId');
  },
};

export function abrirDB(nome = DB_NOME, versao = DB_VERSAO, idb = globalThis.indexedDB) {
  return new Promise((resolve, reject) => {
    if (!idb) {
      reject(new Error('Este navegador não suporta IndexedDB.'));
      return;
    }
    const req = idb.open(nome, versao);
    req.onupgradeneeded = (e) => {
      const db = req.result;
      for (let v = e.oldVersion + 1; v <= versao; v++) {
        if (!MIGRACOES[v]) throw new Error(`Migração ${v} não existe.`);
        MIGRACOES[v](db, req.transaction);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // Se outra aba abrir uma versão nova do banco, fecha esta conexão para não travar.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
}

/**
 * Executa uma transação. `operacao(t, definir, falhar)` faz os pedidos ao banco;
 * `definir(valor)` guarda o resultado; `falhar(erro)` cancela tudo.
 * A promessa só resolve quando a transação foi gravada (oncomplete).
 */
function executar(db, stores, modo, operacao) {
  return new Promise((resolve, reject) => {
    let t;
    try {
      t = db.transaction(stores, modo);
    } catch (e) {
      reject(e);
      return;
    }
    let resultado;
    let erroProprio = null;
    const definir = (v) => { resultado = v; };
    const falhar = (erro) => {
      erroProprio = erro;
      try { t.abort(); } catch { /* já finalizada */ }
    };
    t.oncomplete = () => resolve(resultado);
    t.onabort = () => reject(erroProprio || t.error || new Error('A operação foi cancelada.'));
    try {
      operacao(t, definir, falhar);
    } catch (e) {
      falhar(e);
    }
  });
}

export function naoEncontrado() {
  const e = new Error('Pedido não encontrado. Ele pode ter sido excluído.');
  e.name = 'NaoEncontrado';
  return e;
}

export async function criarPedido(db, dados, agora = new Date()) {
  const limpos = validarDados(dados);
  const iso = agora.toISOString();
  const pedido = {
    id: novoId(),
    ...limpos,
    status: STATUS.PENDENTE,
    criadoEm: iso,
    baixadoEm: null,
    atualizadoEm: iso,
    fotoIds: [],
  };
  return executar(db, 'pedidos', 'readwrite', (t, definir) => {
    t.objectStore('pedidos').add(pedido);
    definir(pedido);
  });
}

export function obterPedido(db, id) {
  return executar(db, 'pedidos', 'readonly', (t, definir) => {
    const r = t.objectStore('pedidos').get(id);
    r.onsuccess = () => definir(r.result ?? null);
  });
}

export function listarPedidos(db) {
  return executar(db, 'pedidos', 'readonly', (t, definir) => {
    const r = t.objectStore('pedidos').getAll();
    r.onsuccess = () => definir(r.result);
  });
}

/** Lê o pedido, aplica `mudar(pedido)` e grava — tudo na mesma transação. */
function alterarPedido(db, id, mudar, agora = new Date()) {
  return executar(db, 'pedidos', 'readwrite', (t, definir, falhar) => {
    const store = t.objectStore('pedidos');
    const r = store.get(id);
    r.onsuccess = () => {
      if (!r.result) return falhar(naoEncontrado());
      try {
        const novo = { ...r.result, ...mudar(r.result), atualizadoEm: agora.toISOString() };
        store.put(novo);
        definir(novo);
      } catch (e) {
        falhar(e);
      }
    };
  });
}

export async function atualizarPedido(db, id, dados, agora = new Date()) {
  const limpos = validarDados(dados);
  return alterarPedido(db, id, () => limpos, agora);
}

/** Exclui o pedido e todas as fotos dele. */
export function excluirPedido(db, id) {
  return executar(db, ['pedidos', 'fotos'], 'readwrite', (t, definir, falhar) => {
    const pedidos = t.objectStore('pedidos');
    const fotos = t.objectStore('fotos');
    const r = pedidos.get(id);
    r.onsuccess = () => {
      if (!r.result) return falhar(naoEncontrado());
      pedidos.delete(id);
      const rf = fotos.index('pedidoId').getAllKeys(id);
      rf.onsuccess = () => {
        for (const fotoId of rf.result) fotos.delete(fotoId);
        definir(true);
      };
    };
  });
}
