// Acesso ao IndexedDB. Todas as funções recebem o `db` aberto por abrirDB().
import { STATUS, validarDados, novoId } from './pedidos.js';

export const DB_NOME = 'controle-saidas';
export const DB_VERSAO = 2;

// Chave do store `meta` com o último número curto usado (#001, #002...). Números nunca são reaproveitados.
const ULTIMO_NUMERO = 'ultimoNumero';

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
  // 1.6.0: número curto do pedido. Numera os pedidos que já existem pela ordem de saída
  // (o mais antigo é o 1). Nada é apagado: só acrescenta o campo `numero`.
  2(db, t) {
    db.createObjectStore('meta', { keyPath: 'chave' });
    const pedidos = t.objectStore('pedidos');
    pedidos.createIndex('numero', 'numero', { unique: true });
    const r = pedidos.getAll();
    r.onsuccess = () => {
      const lista = r.result.sort((a, b) =>
        (a.criadoEm || '').localeCompare(b.criadoEm || '') || a.id.localeCompare(b.id));
      lista.forEach((p, i) => pedidos.put({ ...p, numero: i + 1 }));
      t.objectStore('meta').put({ chave: ULTIMO_NUMERO, valor: lista.length });
    };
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

/**
 * Monta os registros do store `fotos`.
 * Cada item de `fotos` vem de comprimirFoto(): { blob, miniatura, largura, altura }.
 */
function montarFotos(pedidoId, fotos, iso) {
  return fotos.map((f) => {
    if (!(f?.blob instanceof Blob)) throw new Error('Foto inválida.');
    return {
      id: novoId(),
      pedidoId,
      blob: f.blob,
      miniatura: f.miniatura ?? null,
      largura: f.largura ?? null,
      altura: f.altura ?? null,
      criadoEm: iso,
    };
  });
}

/** Cria o pedido (pendente) e grava as fotos na mesma transação: ou salva tudo, ou nada. */
export async function criarPedido(db, dados, agora = new Date(), fotos = []) {
  const limpos = validarDados(dados);
  const iso = agora.toISOString();
  const id = novoId();
  const registrosFotos = montarFotos(id, fotos, iso);
  return executar(db, ['pedidos', 'fotos', 'meta'], 'readwrite', (t, definir) => {
    proximoNumero(t, (numero) => {
      const pedido = {
        id,
        numero,
        ...limpos,
        status: STATUS.PENDENTE,
        criadoEm: iso,
        baixadoEm: null,
        atualizadoEm: iso,
        fotoIds: registrosFotos.map((f) => f.id),
      };
      const storeFotos = t.objectStore('fotos');
      for (const f of registrosFotos) storeFotos.add(f);
      t.objectStore('pedidos').add(pedido);
      definir(pedido);
    });
  });
}

/**
 * Reserva o próximo número curto dentro da transação `t` (precisa dos stores `meta` e `pedidos`).
 * Pula números já usados (ex.: vindos de um backup importado). Chama `usar(numero)`.
 */
export function proximoNumero(t, usar) {
  const meta = t.objectStore('meta');
  const indice = t.objectStore('pedidos').index('numero');
  const r = meta.get(ULTIMO_NUMERO);
  r.onsuccess = () => {
    let candidato = (r.result?.valor ?? 0) + 1;
    const tentar = () => {
      const k = indice.getKey(candidato);
      k.onsuccess = () => {
        if (k.result !== undefined) { candidato++; tentar(); return; }
        meta.put({ chave: ULTIMO_NUMERO, valor: candidato });
        usar(candidato);
      };
    };
    tentar();
  };
}

/** Registra que `numero` foi usado (ex.: importado), para os próximos não repetirem. */
export function registrarNumeroUsado(t, numero) {
  const meta = t.objectStore('meta');
  const r = meta.get(ULTIMO_NUMERO);
  r.onsuccess = () => {
    if ((r.result?.valor ?? 0) < numero) meta.put({ chave: ULTIMO_NUMERO, valor: numero });
  };
}

/** Anexa fotos a um pedido existente (pendente ou baixado). Devolve o pedido atualizado. */
export async function adicionarFotos(db, pedidoId, fotos, agora = new Date()) {
  const iso = agora.toISOString();
  const registros = montarFotos(pedidoId, fotos, iso);
  return executar(db, ['pedidos', 'fotos'], 'readwrite', (t, definir, falhar) => {
    const pedidos = t.objectStore('pedidos');
    const r = pedidos.get(pedidoId);
    r.onsuccess = () => {
      if (!r.result) return falhar(naoEncontrado());
      const storeFotos = t.objectStore('fotos');
      for (const f of registros) storeFotos.add(f);
      const novo = {
        ...r.result,
        fotoIds: [...(r.result.fotoIds ?? []), ...registros.map((f) => f.id)],
        atualizadoEm: iso,
      };
      pedidos.put(novo);
      definir(novo);
    };
  });
}

/** Remove uma foto do pedido. Devolve o pedido atualizado. */
export function removerFoto(db, pedidoId, fotoId, agora = new Date()) {
  return executar(db, ['pedidos', 'fotos'], 'readwrite', (t, definir, falhar) => {
    const pedidos = t.objectStore('pedidos');
    const r = pedidos.get(pedidoId);
    r.onsuccess = () => {
      if (!r.result) return falhar(naoEncontrado());
      t.objectStore('fotos').delete(fotoId);
      const novo = {
        ...r.result,
        fotoIds: (r.result.fotoIds ?? []).filter((x) => x !== fotoId),
        atualizadoEm: agora.toISOString(),
      };
      pedidos.put(novo);
      definir(novo);
    };
  });
}

/** Fotos completas de um pedido, na ordem em que foram anexadas. */
export async function listarFotos(db, pedido) {
  const ids = pedido?.fotoIds ?? [];
  const fotos = await executar(db, 'fotos', 'readonly', (t, definir) => {
    const store = t.objectStore('fotos');
    const lista = new Array(ids.length);
    ids.forEach((fid, i) => {
      const r = store.get(fid);
      r.onsuccess = () => { lista[i] = r.result; };
    });
    definir(lista);
  });
  return fotos.filter(Boolean); // ignora foto que não existe mais, mantendo a ordem
}

/** Miniatura da primeira foto de cada pedido: Map(pedidoId -> Blob). */
export function obterMiniaturas(db, pedidos) {
  return executar(db, 'fotos', 'readonly', (t, definir) => {
    const store = t.objectStore('fotos');
    const mapa = new Map();
    for (const p of pedidos) {
      const primeira = p.fotoIds?.[0];
      if (!primeira) continue;
      const r = store.get(primeira);
      r.onsuccess = () => {
        const f = r.result;
        if (f) mapa.set(p.id, f.miniatura || f.blob);
      };
    }
    definir(mapa);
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

/** Marca como baixado (OK) com a data/hora da baixa. */
export function darBaixa(db, id, agora = new Date()) {
  return alterarPedido(db, id, (p) => {
    if (p.status === STATUS.BAIXADO) throw erroDeEstado('Este pedido já está baixado.');
    return { status: STATUS.BAIXADO, baixadoEm: agora.toISOString() };
  }, agora);
}

/** Volta o pedido para pendente e limpa a data da baixa. */
export function desfazerBaixa(db, id, agora = new Date()) {
  return alterarPedido(db, id, (p) => {
    if (p.status !== STATUS.BAIXADO) throw erroDeEstado('Este pedido já está pendente.');
    return { status: STATUS.PENDENTE, baixadoEm: null };
  }, agora);
}

function erroDeEstado(mensagem) {
  const e = new Error(mensagem);
  e.name = 'ErroValidacao';
  return e;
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
