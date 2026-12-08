// Regras puras (sem DOM e sem banco): validação, busca, ordenação e datas.

export const STATUS = Object.freeze({ PENDENTE: 'pendente', BAIXADO: 'baixado' });

export class ErroValidacao extends Error {
  constructor(mensagem) {
    super(mensagem);
    this.name = 'ErroValidacao';
  }
}

/** Valida e limpa os dados digitados. Lança ErroValidacao se o cliente estiver vazio. */
export function validarDados({ cliente, descricao } = {}) {
  const c = (cliente ?? '').toString().trim();
  if (!c) throw new ErroValidacao('Informe o nome do cliente.');
  return { cliente: c, descricao: (descricao ?? '').toString().trim() };
}

/** Minúsculas e sem acentos, para comparar textos na busca. */
export function normalizar(texto) {
  return (texto ?? '')
    .toString()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/** Data usada para ordenar: baixados pela data da baixa, os demais pela data de saída. */
function dataDeOrdem(p) {
  return (p.status === STATUS.BAIXADO && p.baixadoEm) || p.criadoEm || '';
}

/** Número curto do pedido: 14 -> "#014". Sem número -> "". */
export function formatarNumero(numero) {
  return Number.isInteger(numero) && numero > 0 ? `#${String(numero).padStart(3, '0')}` : '';
}

/** Formas do número aceitas na busca: "#014", "014", "#14" e "14". */
function textoDoNumero(numero) {
  if (!formatarNumero(numero)) return '';
  return `${formatarNumero(numero)} #${numero} ${String(numero).padStart(3, '0')}`;
}

/**
 * Filtra por status e busca (todas as palavras precisam aparecer no número, cliente ou descrição)
 * e ordena do mais recente para o mais antigo.
 */
export function filtrarPedidos(lista, { status, busca = '' } = {}) {
  const termos = normalizar(busca).split(/\s+/).filter(Boolean);
  return lista
    .filter((p) => !status || p.status === status)
    .filter((p) => {
      if (!termos.length) return true;
      const alvo = normalizar(`${textoDoNumero(p.numero)} ${p.cliente} ${p.descricao ?? ''}`);
      return termos.every((t) => alvo.includes(t));
    })
    .sort((a, b) => dataDeOrdem(b).localeCompare(dataDeOrdem(a)));
}

export function contarPorStatus(lista) {
  const cont = { [STATUS.PENDENTE]: 0, [STATUS.BAIXADO]: 0 };
  for (const p of lista) if (p.status in cont) cont[p.status]++;
  return cont;
}

/** "07/12/2026 14:35" no horário local do aparelho. */
export function formatarDataHora(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const dd = (n) => String(n).padStart(2, '0');
  return `${dd(d.getDate())}/${dd(d.getMonth() + 1)}/${d.getFullYear()} ${dd(d.getHours())}:${dd(d.getMinutes())}`;
}

/** UUID v4. Usa crypto.randomUUID quando existe (só em HTTPS/localhost). */
export function novoId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
