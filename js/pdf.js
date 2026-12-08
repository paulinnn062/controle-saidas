// PDF das saídas pendentes para o vendedor: uma capa com a lista (quando há mais de um pedido)
// e uma página por pedido, com cliente, data, descrição e as fotos grandes.
// Feito à mão, sem bibliotecas: texto em Helvetica (fonte padrão de todo leitor de PDF,
// codificação WinAnsi, que cobre os acentos do português) e fotos JPEG embutidas como estão.
// Módulo puro (sem DOM): recebe as fotos já em bytes JPEG e devolve os bytes do PDF.

import { formatarDataHora, formatarNumero } from './pedidos.js';

// A4 em pontos (1/72 pol.).
export const PAGINA = Object.freeze({ largura: 595.28, altura: 841.89, margem: 40 });
const { largura: LP, altura: AP, margem: M } = PAGINA;
const LARGURA_UTIL = LP - 2 * M;
const ALTURA_MIN_FOTO = 190; // menor altura de linha de fotos antes de passar para outra página

/* ---------------- Texto ---------------- */

// Larguras da Helvetica (1/1000 do tamanho da fonte), caracteres 32 a 126.
const LARGURAS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, // espaço a /
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, // 0 a ?
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, // @ a O
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, // P a _
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, // ` a o
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584, // p a ~
];
const FATOR_NEGRITO = 1.1; // a Helvetica-Bold é um pouco mais larga (estimativa com folga)

// Caracteres fora do Latin-1 que existem na codificação WinAnsi.
const WINANSI_EXTRA = {
  '€': 0x80, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94,
  '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99,
};
const LARGURA_EXTRA = { 0x80: 556, 0x85: 1000, 0x91: 222, 0x92: 222, 0x93: 333, 0x94: 333, 0x95: 350, 0x96: 556, 0x97: 1000, 0x99: 1000 };

/** Converte o texto para a codificação WinAnsi (um caractere = um byte, como string). */
export function paraWinAnsi(texto) {
  let saida = '';
  for (const c of String(texto ?? '').replace(/\t/g, ' ')) {
    const n = c.codePointAt(0);
    if ((n >= 32 && n <= 126) || (n >= 160 && n <= 255)) saida += c;
    else if (WINANSI_EXTRA[c]) saida += String.fromCharCode(WINANSI_EXTRA[c]);
    else if (n < 32 || (n >= 127 && n < 160)) continue; // controles
    else {
      // Tenta sem o acento (ex.: "ő" vira "o"); se não der, "?".
      const base = c.normalize('NFD')[0];
      const b = base.codePointAt(0);
      saida += b >= 32 && b <= 126 ? base : '?';
    }
  }
  return saida;
}

function larguraCaractere(codigo) {
  if (codigo >= 32 && codigo <= 126) return LARGURAS[codigo - 32];
  if (LARGURA_EXTRA[codigo]) return LARGURA_EXTRA[codigo];
  if (codigo >= 160) {
    const base = String.fromCharCode(codigo).normalize('NFD').codePointAt(0);
    if (base >= 32 && base <= 126) return LARGURAS[base - 32];
  }
  return 556;
}

/** Largura do texto (já em WinAnsi) em pontos. */
export function larguraTexto(textoWinAnsi, tamanho, negrito = false) {
  let soma = 0;
  for (let i = 0; i < textoWinAnsi.length; i++) soma += larguraCaractere(textoWinAnsi.charCodeAt(i));
  return (soma * tamanho / 1000) * (negrito ? FATOR_NEGRITO : 1);
}

/** Quebra o texto em linhas que cabem na largura. Respeita as quebras de linha do texto. */
export function quebrarLinhas(texto, tamanho, largura, negrito = false) {
  const linhas = [];
  const cabe = (t) => larguraTexto(t, tamanho, negrito) <= largura;
  for (const paragrafo of String(texto ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const palavras = paraWinAnsi(paragrafo).split(' ').filter(Boolean);
    if (!palavras.length) { linhas.push(''); continue; }
    let atual = '';
    for (let palavra of palavras) {
      const tentativa = atual ? `${atual} ${palavra}` : palavra;
      if (cabe(tentativa)) { atual = tentativa; continue; }
      if (atual) linhas.push(atual);
      // Palavra maior que a linha: corta em pedaços.
      while (!cabe(palavra)) {
        let n = palavra.length - 1;
        while (n > 1 && !cabe(palavra.slice(0, n))) n--;
        linhas.push(palavra.slice(0, n));
        palavra = palavra.slice(n);
      }
      atual = palavra;
    }
    linhas.push(atual);
  }
  return linhas;
}

const escaparTexto = (t) => t.replace(/[\\()]/g, (c) => `\\${c}`);
const num = (n) => (Math.round(n * 100) / 100).toString();

/* ---------------- Montagem das páginas ---------------- */

/** Escreve páginas de cima para baixo, abrindo página nova quando o espaço acaba. */
class Escritor {
  constructor() {
    this.paginas = [];
    this.novaPagina();
  }

  novaPagina() {
    this.pagina = { ops: [], imagens: [] };
    this.paginas.push(this.pagina);
    this.y = AP - M;
  }

  /** Garante `altura` livre; senão abre página nova e chama `aoQuebrar` (cabeçalho de continuação). */
  reservar(altura, aoQuebrar) {
    if (this.y - altura >= M) return;
    this.novaPagina();
    aoQuebrar?.();
  }

  linha(texto, { tamanho = 12, negrito = false, cinza = false, x = M } = {}) {
    const fonte = negrito ? 'F2' : 'F1';
    const cor = cinza ? '0.42 g' : '0.08 g';
    const base = this.y - tamanho; // linha de base
    this.pagina.ops.push(`BT ${cor} /${fonte} ${num(tamanho)} Tf ${num(x)} ${num(base)} Td (${escaparTexto(texto)}) Tj ET`);
  }

  /** Parágrafo com quebra automática de linha (e de página). */
  paragrafo(texto, { tamanho = 12, negrito = false, cinza = false, entrelinha = 1.3, largura = LARGURA_UTIL, aoQuebrar } = {}) {
    const altura = tamanho * entrelinha;
    for (const l of quebrarLinhas(texto, tamanho, largura, negrito)) {
      this.reservar(altura, aoQuebrar);
      this.linha(l, { tamanho, negrito, cinza });
      this.y -= altura;
    }
  }

  espaco(pontos) { this.y -= pontos; }

  separador() {
    this.reservar(12);
    const y = this.y - 6;
    this.pagina.ops.push(`0.8 G 0.75 w ${num(M)} ${num(y)} m ${num(LP - M)} ${num(y)} l S`);
    this.y -= 12;
  }

  imagem(indice, x, y, largura, altura) {
    const nome = `Im${indice}`;
    if (!this.pagina.imagens.includes(indice)) this.pagina.imagens.push(indice);
    this.pagina.ops.push(`q ${num(largura)} 0 0 ${num(altura)} ${num(x)} ${num(y)} cm /${nome} Do Q`);
    this.pagina.ops.push(`0.82 G 0.5 w ${num(x)} ${num(y)} ${num(largura)} ${num(altura)} re S`);
  }
}

/**
 * Distribui as fotos em grade: 1 foto ocupa a área toda; mais fotos vão em 2 colunas.
 * Devolve quantas fotos couberam e a posição de cada uma (encaixadas sem distorcer).
 */
export function distribuirFotos(fotos, area) {
  const { x, topo, largura, altura } = area;
  if (!fotos.length) return { usadas: 0, posicoes: [] };
  const colunas = fotos.length === 1 ? 1 : 2;
  const maxLinhas = Math.max(1, Math.floor(altura / ALTURA_MIN_FOTO));
  const linhas = Math.min(Math.ceil(fotos.length / colunas), maxLinhas);
  const usadas = Math.min(fotos.length, linhas * colunas);
  const vao = 10;
  const larguraCelula = (largura - vao * (colunas - 1)) / colunas;
  // Não estica a célula além do necessário para uma foto em pé (evita espaço vazio).
  const alturaCelula = Math.min((altura - vao * (linhas - 1)) / linhas, larguraCelula * 1.4);
  const posicoes = [];
  for (let i = 0; i < usadas; i++) {
    const f = fotos[i];
    const escala = Math.min(larguraCelula / f.largura, alturaCelula / f.altura);
    const w = f.largura * escala;
    const h = f.altura * escala;
    const col = i % colunas;
    const lin = Math.floor(i / colunas);
    const cx = x + col * (larguraCelula + vao);
    const cy = topo - lin * (alturaCelula + vao);
    posicoes.push({ x: cx + (larguraCelula - w) / 2, y: cy - h, largura: w, altura: h });
  }
  return { usadas, posicoes };
}

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function capa(esc, pedidos, geradoEm) {
  const totalFotos = pedidos.reduce((n, p) => n + p.fotos.length, 0);
  esc.paragrafo('Saídas pendentes', { tamanho: 24, negrito: true });
  esc.espaco(4);
  esc.paragrafo(`${plural(pedidos.length, 'pedido', 'pedidos')} · ${plural(totalFotos, 'foto', 'fotos')} · gerado em ${formatarDataHora(geradoEm)}`, { tamanho: 11, cinza: true });
  esc.espaco(6);
  esc.separador();
  pedidos.forEach((p, i) => {
    esc.reservar(48);
    esc.paragrafo(`${formatarNumero(p.numero) || `${i + 1}.`} ${p.cliente}`, { tamanho: 14, negrito: true });
    const resumo = (p.descricao || 'Sem descrição').replace(/\s+/g, ' ').trim();
    const curto = resumo.length > 140 ? `${resumo.slice(0, 139)}…` : resumo;
    esc.paragrafo(curto, { tamanho: 11 });
    esc.paragrafo(`Saída: ${formatarDataHora(p.criadoEm)} · ${plural(p.fotos.length, 'foto', 'fotos')} · página ${p.paginaInicial}`, { tamanho: 10, cinza: true });
    esc.espaco(10);
  });
}

function paginaDoPedido(esc, p, indice, total, registrarImagem) {
  const continuacao = () => {
    esc.paragrafo(`${formatarNumero(p.numero) ? `${formatarNumero(p.numero)} · ` : ''}${p.cliente} (continuação)`, { tamanho: 12, negrito: true, cinza: true });
    esc.espaco(6);
  };
  esc.paragrafo(total > 1 ? `PEDIDO ${indice + 1} DE ${total}` : 'SAÍDA PENDENTE', { tamanho: 9, negrito: true, cinza: true });
  esc.espaco(4);
  const numero = formatarNumero(p.numero);
  esc.paragrafo(numero ? `${numero} · ${p.cliente}` : p.cliente, { tamanho: 22, negrito: true, entrelinha: 1.2 });
  esc.espaco(2);
  esc.paragrafo(`Saída: ${formatarDataHora(p.criadoEm)} · ${plural(p.fotos.length, 'foto', 'fotos')}`, { tamanho: 11, cinza: true });
  esc.espaco(10);
  esc.paragrafo('DESCRIÇÃO', { tamanho: 9, negrito: true, cinza: true });
  esc.espaco(2);
  esc.paragrafo(p.descricao?.trim() || 'Sem descrição', { tamanho: 13, cinza: !p.descricao?.trim(), aoQuebrar: continuacao });
  esc.espaco(4);
  esc.separador();

  let resto = p.fotos;
  while (resto.length) {
    let altura = esc.y - M;
    if (altura < ALTURA_MIN_FOTO) {
      esc.novaPagina();
      continuacao();
      altura = esc.y - M;
    }
    const { usadas, posicoes } = distribuirFotos(resto, { x: M, topo: esc.y, largura: LARGURA_UTIL, altura });
    posicoes.forEach((pos, i) => esc.imagem(registrarImagem(resto[i]), pos.x, pos.y, pos.largura, pos.altura));
    resto = resto.slice(usadas);
    esc.y = M; // a grade usa o resto da página
  }
}

/* ---------------- Arquivo PDF ---------------- */

/** "\xff..." (um byte por caractere) para Uint8Array. */
function bytes(texto) {
  const b = new Uint8Array(texto.length);
  for (let i = 0; i < texto.length; i++) b[i] = texto.charCodeAt(i) & 0xff;
  return b;
}

/**
 * Monta o PDF.
 * pedidos: [{ numero?, cliente, descricao, criadoEm, fotos: [{ bytes: Uint8Array (JPEG), largura, altura }] }]
 * Devolve Uint8Array com o arquivo.
 */
export function montarPdfSaidas(pedidos, { geradoEm = new Date().toISOString() } = {}) {
  if (!pedidos?.length) throw new Error('Nenhum pedido selecionado.');
  const imagens = []; // fotos na ordem em que aparecem
  const registrarImagem = (foto) => {
    let i = imagens.indexOf(foto);
    if (i < 0) { imagens.push(foto); i = imagens.length - 1; }
    return i;
  };

  // Primeiro as páginas dos pedidos (para saber em que página cada um começa), depois a capa.
  const corpo = new Escritor();
  corpo.paginas.length = 0;
  const comCapa = pedidos.length > 1;
  const itens = pedidos.map((p) => ({ ...p, fotos: p.fotos ?? [] }));
  itens.forEach((p, i) => {
    corpo.novaPagina();
    p.paginaInicial = corpo.paginas.length; // ajustado abaixo com as páginas da capa
    paginaDoPedido(corpo, p, i, itens.length, registrarImagem);
  });
  let paginas = corpo.paginas;
  if (comCapa) {
    // A capa pode ter mais de uma página: calcula duas vezes para acertar os números.
    let capaPaginas = 1;
    for (let tentativa = 0; tentativa < 2; tentativa++) {
      const comDeslocamento = itens.map((p) => ({ ...p, paginaInicial: p.paginaInicial + capaPaginas }));
      const e = new Escritor();
      capa(e, comDeslocamento, geradoEm);
      if (e.paginas.length === capaPaginas || tentativa === 1) {
        paginas = [...e.paginas, ...corpo.paginas];
        break;
      }
      capaPaginas = e.paginas.length;
    }
  }

  // Rodapé com data e número da página.
  paginas.forEach((pg, i) => {
    const texto = paraWinAnsi(`Controle de Saídas · gerado em ${formatarDataHora(geradoEm)} · página ${i + 1} de ${paginas.length}`);
    pg.ops.push(`BT 0.55 g /F1 8 Tf ${num(M)} ${num(M / 2)} Td (${escaparTexto(texto)}) Tj ET`);
  });

  // Objetos: 1 catálogo, 2 árvore de páginas, 3 e 4 fontes, depois imagens, depois página+conteúdo.
  const partes = [];
  const offsets = [];
  let tamanho = 0;
  const escrever = (b) => { partes.push(b); tamanho += b.length; };
  const objeto = (id, dicionario, fluxo = null) => {
    offsets[id] = tamanho;
    if (fluxo) {
      escrever(bytes(`${id} 0 obj\n${dicionario.replace(/>>$/, ` /Length ${fluxo.length} >>`)}\nstream\n`));
      escrever(fluxo);
      escrever(bytes('\nendstream\nendobj\n'));
    } else {
      escrever(bytes(`${id} 0 obj\n${dicionario}\nendobj\n`));
    }
  };

  const idImagem = (i) => 5 + i;
  const idPagina = (i) => 5 + imagens.length + i * 2;
  const totalObjetos = 5 + imagens.length + paginas.length * 2;

  escrever(bytes('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'));
  objeto(1, '<< /Type /Catalog /Pages 2 0 R >>');
  objeto(2, `<< /Type /Pages /Count ${paginas.length} /Kids [${paginas.map((_, i) => `${idPagina(i)} 0 R`).join(' ')}] >>`);
  objeto(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  objeto(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  imagens.forEach((f, i) => {
    objeto(idImagem(i), `<< /Type /XObject /Subtype /Image /Width ${f.largura} /Height ${f.altura} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode >>`, f.bytes);
  });
  paginas.forEach((pg, i) => {
    const xobj = pg.imagens.map((n) => `/Im${n} ${idImagem(n)} 0 R`).join(' ');
    objeto(idPagina(i), `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(LP)} ${num(AP)}] `
      + `/Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xobj ? ` /XObject << ${xobj} >>` : ''} >> /Contents ${idPagina(i) + 1} 0 R >>`);
    objeto(idPagina(i) + 1, '<< >>', bytes(pg.ops.join('\n')));
  });

  const inicioXref = tamanho;
  let xref = `xref\n0 ${totalObjetos}\n0000000000 65535 f \n`;
  for (let id = 1; id < totalObjetos; id++) xref += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  escrever(bytes(`${xref}trailer\n<< /Size ${totalObjetos} /Root 1 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`));

  const saida = new Uint8Array(tamanho);
  let pos = 0;
  for (const b of partes) { saida.set(b, pos); pos += b.length; }
  return saida;
}

/** "saidas-08-12-2026-1430.pdf" (sem nome de cliente). */
export function nomeDoPdf(agora = new Date()) {
  const dd = (n) => String(n).padStart(2, '0');
  return `saidas-${dd(agora.getDate())}-${dd(agora.getMonth() + 1)}-${agora.getFullYear()}-${dd(agora.getHours())}${dd(agora.getMinutes())}.pdf`;
}
