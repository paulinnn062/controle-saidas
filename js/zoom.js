// Cálculos do zoom do visualizador de fotos (funções puras, sem DOM).
// Estado = { s: escala, x, y: deslocamento em px }. Coordenadas relativas ao CENTRO da área;
// a foto (já encaixada na tela) fica centralizada e é transformada com
// `translate(x, y) scale(s)` a partir do próprio centro.

export const ESCALA_MIN = 1;
export const ESCALA_MAX = 5;
export const ESCALA_TOQUE_DUPLO = 2.5;

export const ESTADO_INICIAL = Object.freeze({ s: 1, x: 0, y: 0 });

export function limitarEscala(s) {
  return Math.min(ESCALA_MAX, Math.max(ESCALA_MIN, s));
}

// Muda a escala mantendo parado o ponto da foto que está sob (px, py).
export function zoomNoPonto(estado, novaEscala, px, py) {
  const s = limitarEscala(novaEscala);
  const f = s / estado.s;
  return { s, x: px - (px - estado.x) * f, y: py - (py - estado.y) * f };
}

// Impede que a foto saia da tela: com zoom, a borda da foto não passa da borda da área;
// no eixo em que a foto ampliada ainda cabe, fica centralizada.
export function limitarPosicao(estado, foto, area) {
  const folgaX = Math.max(0, (foto.largura * estado.s - area.largura) / 2);
  const folgaY = Math.max(0, (foto.altura * estado.s - area.altura) / 2);
  const prender = (v, m) => Math.min(m, Math.max(-m, v)) || 0;
  return { s: estado.s, x: prender(estado.x, folgaX), y: prender(estado.y, folgaY) };
}

// Pinça: a partir do estado do início do gesto, aplica a razão entre distâncias dos dedos
// e acompanha o movimento do ponto médio (permite ampliar e arrastar ao mesmo tempo).
export function aplicarPinca(inicio, distInicio, distAgora, medioInicio, medioAgora) {
  const s = limitarEscala(inicio.s * (distAgora / distInicio));
  const f = s / inicio.s;
  return {
    s,
    x: medioAgora.x - (medioInicio.x - inicio.x) * f,
    y: medioAgora.y - (medioInicio.y - inicio.y) * f,
  };
}

// Toque duplo: sem zoom => amplia no ponto tocado; com zoom => volta ao normal.
export function alternarToqueDuplo(estado, px, py) {
  if (estado.s > 1.01) return { ...ESTADO_INICIAL };
  return zoomNoPonto(estado, ESCALA_TOQUE_DUPLO, px, py);
}

// Escala muito próxima de 1 volta exatamente ao normal (evita "quase sem zoom").
export function arredondarFim(estado) {
  return estado.s < 1.05 ? { ...ESTADO_INICIAL } : estado;
}
