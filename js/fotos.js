// Compressão de fotos no navegador (canvas). Regra do projeto (desde 1.4.0): largura máxima 1920px, JPEG 0.85.

export const LARGURA_MAXIMA = 1920;
export const QUALIDADE = 0.85;
export const LARGURA_MINIATURA = 240;
export const QUALIDADE_MINIATURA = 0.7;
// Fotos dentro do PDF para o vendedor: menores, para o arquivo ficar leve no WhatsApp.
export const LARGURA_PDF = 1280;
export const QUALIDADE_PDF = 0.8;

/** Reduz proporcionalmente até a largura máxima. Nunca aumenta a imagem. */
export function calcularDimensoes(largura, altura, max = LARGURA_MAXIMA) {
  if (!(largura > 0 && altura > 0)) throw new Error('Imagem sem tamanho válido.');
  if (largura <= max) return { largura, altura };
  return { largura: max, altura: Math.max(1, Math.round(altura * (max / largura))) };
}

/**
 * Lê o arquivo escolhido (câmera/galeria) e devolve
 * { blob: JPEG até 1920px, miniatura: JPEG 240px, largura, altura }.
 */
export async function comprimirFoto(arquivo) {
  return comprimirFonte(await carregarImagem(arquivo));
}

/**
 * Mesmo resultado de comprimirFoto, a partir de uma imagem já decodificada
 * (ImageBitmap, canvas ou <img>) — usado pela câmera do app. Fecha o ImageBitmap no fim.
 */
export async function comprimirFonte(fonte) {
  try {
    const grande = await desenhar(fonte, LARGURA_MAXIMA, QUALIDADE);
    const mini = await desenhar(fonte, LARGURA_MINIATURA, QUALIDADE_MINIATURA);
    return { blob: grande.blob, largura: grande.largura, altura: grande.altura, miniatura: mini.blob };
  } finally {
    fonte.close?.(); // libera memória do ImageBitmap
  }
}

/** Reduz uma foto salva para ir no PDF: { bytes (JPEG), largura, altura }. */
export async function fotoParaPdf(blob) {
  const fonte = await carregarImagem(blob);
  try {
    const r = await desenhar(fonte, LARGURA_PDF, QUALIDADE_PDF);
    return { bytes: new Uint8Array(await r.blob.arrayBuffer()), largura: r.largura, altura: r.altura };
  } finally {
    fonte.close?.();
  }
}

async function carregarImagem(arquivo) {
  if (typeof createImageBitmap === 'function') {
    try {
      // 'from-image' respeita a rotação gravada pela câmera (EXIF).
      return await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
    } catch {
      // tenta pelo <img> abaixo
    }
  }
  const url = URL.createObjectURL(arquivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error(`Não foi possível ler a imagem "${arquivo.name || 'foto'}". O formato pode não ser suportado.`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function desenhar(fonte, max, qualidade) {
  const { largura, altura } = calcularDimensoes(fonte.naturalWidth || fonte.width, fonte.naturalHeight || fonte.height, max);
  const canvas = document.createElement('canvas');
  canvas.width = largura;
  canvas.height = altura;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; // fundo branco para imagens com transparência
  ctx.fillRect(0, 0, largura, altura);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(fonte, 0, 0, largura, altura);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      canvas.width = canvas.height = 0; // libera memória
      if (blob) resolve({ blob, largura, altura });
      else reject(new Error('Falha ao comprimir a foto (pouca memória?).'));
    }, 'image/jpeg', qualidade);
  });
}
