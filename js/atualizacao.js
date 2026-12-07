// Service worker (modo offline), aviso de nova versão e botão "Instalar".
import { confirmar } from './ui.js';

/* ---------------- Instalação na tela inicial ---------------- */

let eventoInstalar = null;

export const instalacao = {
  get disponivel() { return Boolean(eventoInstalar); },
  async pedir() {
    if (!eventoInstalar) return;
    eventoInstalar.prompt();
    await eventoInstalar.userChoice.catch(() => null);
    eventoInstalar = null;
    window.dispatchEvent(new Event('instalacao-mudou'));
  },
};

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // guarda para mostrar nosso próprio botão
  eventoInstalar = e;
  window.dispatchEvent(new Event('instalacao-mudou'));
});
window.addEventListener('appinstalled', () => {
  eventoInstalar = null;
  window.dispatchEvent(new Event('instalacao-mudou'));
});

/* ---------------- Service worker e atualização ---------------- */

/**
 * @param {{ temRascunho: () => boolean }} opcoes
 *   temRascunho: diz se há algo digitado e não salvo (para avisar antes de recarregar).
 */
export async function iniciarServiceWorker({ temRascunho }) {
  if (!('serviceWorker' in navigator)) return;

  // Só recarrega quando o próprio usuário pediu a atualização.
  let atualizacaoPedida = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (atualizacaoPedida) location.reload();
  });

  let reg;
  try {
    reg = await navigator.serviceWorker.register('./service-worker.js');
  } catch (e) {
    console.warn('Service worker não registrado:', e);
    return;
  }

  const aoEncontrarNova = async (worker) => {
    // Sem controller = primeira instalação, não é "atualização".
    if (!worker || !navigator.serviceWorker.controller) return;
    const versao = await perguntarVersao(worker);
    mostrarFaixa(versao, async () => {
      if (temRascunho() && !(await confirmar(
        'Você tem uma saída começada e não salva. Se atualizar agora, ela será perdida.',
        { titulo: 'Atualizar agora?', ok: 'Atualizar mesmo assim', perigo: true },
      ))) return;
      atualizacaoPedida = true;
      worker.postMessage({ tipo: 'ATUALIZAR' });
    });
  };

  if (reg.waiting) aoEncontrarNova(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const novo = reg.installing;
    novo?.addEventListener('statechange', () => {
      if (novo.state === 'installed') aoEncontrarNova(novo);
    });
  });

  // O app pode ficar aberto por dias: procura versão nova sempre que volta para a tela.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') reg.update().catch(() => {});
  });
}

function perguntarVersao(worker) {
  return new Promise((resolve) => {
    const canal = new MessageChannel();
    const tempo = setTimeout(() => resolve(null), 1500);
    canal.port1.onmessage = (e) => { clearTimeout(tempo); resolve(e.data); };
    worker.postMessage({ tipo: 'VERSAO' }, [canal.port2]);
  });
}

function mostrarFaixa(versao, aoAtualizar) {
  let faixa = document.getElementById('faixa-atualizacao');
  if (!faixa) {
    faixa = document.createElement('div');
    faixa.id = 'faixa-atualizacao';
    faixa.className = 'faixa-atualizacao';
    faixa.setAttribute('role', 'status');
    document.body.prepend(faixa);
  }
  faixa.innerHTML = `
    <span>Nova versão${versao ? ` (v${String(versao).replace(/[^\w.-]/g, '')})` : ''} disponível</span>
    <button type="button" class="botao primario">Atualizar</button>`;
  faixa.querySelector('button').addEventListener('click', aoAtualizar);
}
