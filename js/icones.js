// Ícones próprios em traço (SVG inline, cor = currentColor). Sem emojis no app.

const DESENHOS = {
  mais: '<path d="M12 5v14M5 12h14"/>',
  camera: '<path d="M4 8h3.2l1.8-2.6h6l1.8 2.6H20v11H4z"/><circle cx="12" cy="13" r="3.4"/>',
  galeria: '<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 15.5l-5-5-9.5 9"/>',
  caixa: '<path d="M3.5 7.8L12 3.5l8.5 4.3v8.4L12 20.5l-8.5-4.3z"/><path d="M3.5 7.8L12 12l8.5-4.2M12 12v8.5"/>',
  relogio: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  lapis: '<path d="M4.5 19.5h3.8L19 8.8 15.2 5 4.5 15.7z"/><path d="M13 7.2l3.8 3.8"/>',
  lixeira: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10 11v5M14 11v5"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  desfazer: '<path d="M9 14.5L4.5 10 9 5.5"/><path d="M4.5 10H14a5.5 5.5 0 010 11h-3"/>',
  baixar: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14"/>',
  compartilhar: '<circle cx="6.5" cy="12" r="2.3"/><circle cx="17.5" cy="6" r="2.3"/><circle cx="17.5" cy="18" r="2.3"/><path d="M8.6 10.9l6.8-3.7M8.6 13.1l6.8 3.7"/>',
  arquivo: '<path d="M13.5 3.5H6.5v17h11v-13z"/><path d="M13.5 3.5v4h4M9.5 13h5M9.5 16.5h5"/>',
  backup: '<rect x="3.5" y="4" width="17" height="4.5" rx="1"/><path d="M5 8.5v11h14v-11M10 12.5h4"/>',
  voltar: '<path d="M14.5 5L7.5 12l7 7"/>',
  avancar: '<path d="M9.5 5l7 7-7 7"/>',
  fechar: '<path d="M6 6l12 12M18 6L6 18"/>',
  lanterna: '<path d="M8 3.5h8l-1.5 5h-5z"/><path d="M9.5 8.5h5V20.5h-5z"/><path d="M12 12.5v3"/>',
  busca: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
  escudo: '<path d="M12 3.5l7.5 2.8v5.6c0 4.6-3.2 7.6-7.5 8.6-4.3-1-7.5-4-7.5-8.6V6.3z"/><path d="M8.8 12l2.3 2.3 4.2-4.4"/>',
};

/** Devolve o SVG do ícone. `classe` opcional para ajustes de CSS. */
export function icone(nome, { tamanho = 22, classe = '' } = {}) {
  const desenho = DESENHOS[nome];
  if (!desenho) throw new Error(`Ícone desconhecido: ${nome}`);
  return `<svg class="icone ${classe}" width="${tamanho}" height="${tamanho}" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${desenho}</svg>`;
}

export const NOMES_ICONES = Object.keys(DESENHOS);
