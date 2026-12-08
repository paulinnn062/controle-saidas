// Backup: exporta os pedidos PENDENTES (com fotos) em um único arquivo JSON e importa
// esse arquivo sem duplicar nem sobrescrever pedidos que já existem.
import { listarPedidos, listarFotos, proximoNumero, registrarNumeroUsado } from './db.js';
import { STATUS, novoId } from './pedidos.js';
import { APP_VERSION } from './version.js';

export const IDENTIFICADOR = 'controle-saidas-backup';
export const FORMATO = 1;

/* ---------------- Conversão Blob <-> base64 ---------------- */

export async function blobParaBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binario = '';
  const PEDACO = 0x8000; // evita estourar a pilha com arquivos grandes
  for (let i = 0; i < bytes.length; i += PEDACO) {
    binario += String.fromCharCode.apply(null, bytes.subarray(i, i + PEDACO));
  }
  return btoa(binario);
}

export function base64ParaBlob(base64, tipo = 'image/jpeg') {
  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return new Blob([bytes], { type: tipo });
}

/* ---------------- Exportar ---------------- */

const dd = (n) => String(n).padStart(2, '0');

export function nomeDoArquivo(agora = new Date(), extensao = 'json') {
  const d = `${agora.getFullYear()}-${dd(agora.getMonth() + 1)}-${dd(agora.getDate())}`;
  const h = `${dd(agora.getHours())}${dd(agora.getMinutes())}`;
  return `saidas-pendentes-${d}-${h}.${extensao}`;
}

/** Só os campos do pedido que vão para o arquivo (sem fotoIds: as fotos vão junto). */
function camposDoPedido(p) {
  const { id, numero, cliente, descricao, status, criadoEm, baixadoEm, atualizadoEm } = p;
  return { id, numero, cliente, descricao, status, criadoEm, baixadoEm, atualizadoEm };
}

/**
 * Gera o backup dos pendentes.
 * Devolve { blob, quantidadePedidos, quantidadeFotos }.
 */
export async function gerarBackup(db, agora = new Date()) {
  const pendentes = (await listarPedidos(db))
    .filter((p) => p.status === STATUS.PENDENTE)
    .sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));

  const pedidos = [];
  let quantidadeFotos = 0;
  for (const p of pendentes) {
    const fotos = await listarFotos(db, p);
    const fotosExportadas = [];
    for (const f of fotos) {
      fotosExportadas.push({
        tipo: f.blob.type || 'image/jpeg',
        largura: f.largura ?? null,
        altura: f.altura ?? null,
        criadoEm: f.criadoEm ?? null,
        dados: await blobParaBase64(f.blob),
        miniatura: f.miniatura ? await blobParaBase64(f.miniatura) : null,
      });
    }
    quantidadeFotos += fotosExportadas.length;
    pedidos.push({ ...camposDoPedido(p), fotos: fotosExportadas });
  }

  const conteudo = {
    app: IDENTIFICADOR,
    formato: FORMATO,
    versaoApp: APP_VERSION,
    exportadoEm: agora.toISOString(),
    quantidadePedidos: pedidos.length,
    quantidadeFotos,
    pedidos,
  };
  const blob = new Blob([JSON.stringify(conteudo)], { type: 'application/json' });
  return { blob, quantidadePedidos: pedidos.length, quantidadeFotos };
}

/* ---------------- Ler e validar ---------------- */

export class ErroBackup extends Error {
  constructor(mensagem) {
    super(mensagem);
    this.name = 'ErroValidacao'; // a tela mostra a mensagem como está
  }
}

/** Lê o arquivo (Blob/File ou texto) e confere se é um backup deste app. */
export async function lerBackup(arquivo) {
  const texto = typeof arquivo === 'string' ? arquivo : await arquivo.text();
  let dados;
  try {
    dados = JSON.parse(texto);
  } catch {
    throw new ErroBackup('Este arquivo não é um backup do Controle de Saídas (não foi possível ler).');
  }
  if (dados?.app !== IDENTIFICADOR || !Array.isArray(dados.pedidos)) {
    throw new ErroBackup('Este arquivo não é um backup do Controle de Saídas.');
  }
  if (typeof dados.formato !== 'number' || dados.formato > FORMATO) {
    throw new ErroBackup('Este backup foi feito por uma versão mais nova do app. Atualize o app e tente de novo.');
  }
  return dados;
}

const ehTexto = (v) => typeof v === 'string';
const ehData = (v) => ehTexto(v) && !Number.isNaN(new Date(v).getTime());

/** Converte um pedido do arquivo para os registros do banco. Devolve null se inválido. */
function prepararPedido(bruto) {
  if (!bruto || !ehTexto(bruto.id) || !bruto.id || !ehTexto(bruto.cliente) || !bruto.cliente.trim()) return null;
  if (!Object.values(STATUS).includes(bruto.status) || !ehData(bruto.criadoEm)) return null;
  const fotos = [];
  for (const f of Array.isArray(bruto.fotos) ? bruto.fotos : []) {
    if (!f || !ehTexto(f.dados)) return null;
    try {
      fotos.push({
        id: novoId(), // IDs novos: a identidade que importa é a do pedido
        pedidoId: bruto.id,
        blob: base64ParaBlob(f.dados, f.tipo || 'image/jpeg'),
        miniatura: f.miniatura ? base64ParaBlob(f.miniatura, 'image/jpeg') : null,
        largura: f.largura ?? null,
        altura: f.altura ?? null,
        criadoEm: ehData(f.criadoEm) ? f.criadoEm : bruto.criadoEm,
      });
    } catch {
      return null; // base64 corrompido
    }
  }
  const pedido = {
    id: bruto.id,
    // Número curto (desde 1.6.0; campo opcional — backups antigos não têm). Decidido ao gravar.
    numero: Number.isInteger(bruto.numero) && bruto.numero > 0 ? bruto.numero : null,
    cliente: bruto.cliente.trim(),
    descricao: ehTexto(bruto.descricao) ? bruto.descricao : '',
    status: bruto.status,
    criadoEm: bruto.criadoEm,
    baixadoEm: bruto.status === STATUS.BAIXADO && ehData(bruto.baixadoEm) ? bruto.baixadoEm : null,
    atualizadoEm: ehData(bruto.atualizadoEm) ? bruto.atualizadoEm : bruto.criadoEm,
    fotoIds: fotos.map((f) => f.id),
  };
  return { pedido, fotos };
}

/* ---------------- Importar ---------------- */

/** Grava um pedido se o ID ainda não existir. Resolve 'importado' ou 'existente'. */
function gravarSeNaoExiste(db, { pedido, fotos }) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(['pedidos', 'fotos', 'meta'], 'readwrite');
    let resultado = 'existente';
    t.oncomplete = () => resolve(resultado);
    t.onabort = () => reject(t.error || new Error('Falha ao gravar o pedido importado.'));
    const pedidos = t.objectStore('pedidos');
    const r = pedidos.getKey(pedido.id);
    r.onsuccess = () => {
      if (r.result !== undefined) return; // já existe: não duplica nem sobrescreve
      const gravar = (numero) => {
        const storeFotos = t.objectStore('fotos');
        for (const f of fotos) storeFotos.add(f);
        pedidos.add({ ...pedido, numero });
        resultado = 'importado';
      };
      // Mantém o número do backup se ele estiver livre aqui; senão recebe o próximo.
      if (!pedido.numero) { proximoNumero(t, gravar); return; }
      const k = pedidos.index('numero').getKey(pedido.numero);
      k.onsuccess = () => {
        if (k.result !== undefined) { proximoNumero(t, gravar); return; }
        registrarNumeroUsado(t, pedido.numero);
        gravar(pedido.numero);
      };
    };
  });
}

/**
 * Importa os pedidos do backup. Cada pedido é gravado inteiro (com fotos) ou não é gravado.
 * Devolve { importados, jaExistiam, invalidos, fotos }.
 */
export async function importarBackup(db, dados) {
  const resumo = { importados: 0, jaExistiam: 0, invalidos: 0, fotos: 0 };
  for (const bruto of dados.pedidos) {
    const preparado = prepararPedido(bruto);
    if (!preparado) {
      resumo.invalidos++;
      continue;
    }
    const resultado = await gravarSeNaoExiste(db, preparado);
    if (resultado === 'importado') {
      resumo.importados++;
      resumo.fotos += preparado.fotos.length;
    } else {
      resumo.jaExistiam++;
    }
  }
  return resumo;
}
