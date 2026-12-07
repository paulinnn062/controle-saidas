// Gera os ícones PNG do app sem dependências (desenho por formas geométricas + zlib).
// Uso: node scripts/gerar-icones.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const FUNDO = [18, 19, 21];
const AZUL = [255, 200, 61]; // (nome antigo) cor da caixa: amarelo de sinalização --acento
const VERDE = [63, 207, 142];
const BRANCO = [255, 255, 255];

// Distâncias com sinal (negativo = dentro), em coordenadas 0..1.
const caixaArredondada = (x, y, cx, cy, mw, mh, r) => {
  const qx = Math.abs(x - cx) - mw + r;
  const qy = Math.abs(y - cy) - mh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
const circulo = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) - r;
const segmento = (x, y, ax, ay, bx, by, r) => {
  const px = x - ax, py = y - ay, dx = bx - ax, dy = by - ay;
  const h = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - dx * h, py - dy * h) - r;
};

/** Cor do ponto (x, y). `escala` encolhe o desenho (ícone maskable precisa de margem). */
function corEm(x, y, escala) {
  // centraliza e aplica escala
  x = (x - 0.5) / escala + 0.5;
  y = (y - 0.5) / escala + 0.5;
  // Caixa (mercadoria): contorno azul com faixa da tampa
  const caixa = caixaArredondada(x, y, 0.45, 0.48, 0.25, 0.23, 0.05);
  const contorno = Math.abs(caixa) - 0.032;
  const tampa = segmento(x, y, 0.2, 0.37, 0.7, 0.37, 0.028);
  const fita = segmento(x, y, 0.45, 0.25, 0.45, 0.37, 0.028);
  // Selo verde com "check"
  const selo = circulo(x, y, 0.69, 0.69, 0.17);
  const borda = circulo(x, y, 0.69, 0.69, 0.205);
  const check = Math.min(
    segmento(x, y, 0.61, 0.69, 0.67, 0.75, 0.026),
    segmento(x, y, 0.67, 0.75, 0.78, 0.63, 0.026),
  );
  if (check < 0) return BRANCO;
  if (selo < 0) return VERDE;
  if (borda < 0) return FUNDO; // anel de respiro entre o selo e a caixa
  if (Math.min(contorno, tampa, fita) < 0) return AZUL;
  return FUNDO;
}

function gerarPNG(tamanho, escala) {
  const AMOSTRAS = 4; // antisserrilhado 4x4
  const linhas = Buffer.alloc((tamanho * 3 + 1) * tamanho);
  for (let py = 0; py < tamanho; py++) {
    linhas[py * (tamanho * 3 + 1)] = 0; // filtro "none"
    for (let px = 0; px < tamanho; px++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < AMOSTRAS; sy++) {
        for (let sx = 0; sx < AMOSTRAS; sx++) {
          const c = corEm((px + (sx + 0.5) / AMOSTRAS) / tamanho, (py + (sy + 0.5) / AMOSTRAS) / tamanho, escala);
          r += c[0]; g += c[1]; b += c[2];
        }
      }
      const n = AMOSTRAS * AMOSTRAS;
      const i = py * (tamanho * 3 + 1) + 1 + px * 3;
      linhas[i] = Math.round(r / n);
      linhas[i + 1] = Math.round(g / n);
      linhas[i + 2] = Math.round(b / n);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(tamanho, 0);
  ihdr.writeUInt32BE(tamanho, 4);
  ihdr[8] = 8; // bits
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    bloco('IHDR', ihdr),
    bloco('IDAT', deflateSync(linhas, { level: 9 })),
    bloco('IEND', Buffer.alloc(0)),
  ]);
}

const TABELA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = TABELA_CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function bloco(tipo, dados) {
  const t = Buffer.from(tipo, 'ascii');
  const tam = Buffer.alloc(4);
  tam.writeUInt32BE(dados.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, dados])));
  return Buffer.concat([tam, t, dados, crc]);
}

const pasta = new URL('../icons/', import.meta.url);
mkdirSync(pasta, { recursive: true });
const icones = [
  ['icon-192.png', 192, 1],
  ['icon-512.png', 512, 1],
  ['icon-maskable-512.png', 512, 0.78], // área segura do Android: desenho menor
  ['apple-touch-icon.png', 180, 1],
];
for (const [nome, tamanho, escala] of icones) {
  writeFileSync(new URL(nome, pasta), gerarPNG(tamanho, escala));
  console.log('gerado icons/' + nome);
}
