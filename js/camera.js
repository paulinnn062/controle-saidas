// Câmera dentro do app, em modo sequência: o visor fica aberto e cada toque no disparador
// captura uma foto na hora (sem a tela de confirmação da câmera do Android).
// A foto vem do vídeo da câmera e passa pela mesma compressão das outras (js/fotos.js).

import { comprimirFonte } from './fotos.js';
import { icone } from './icones.js';
import { avisar, confirmar, mensagemDeErro } from './ui.js';

const dialogo = document.getElementById('camera');
let fecharAgora = null; // encerra a câmera aberta (usado ao trocar de tela)
let sessaoAtual = null; // evita que o fim de uma câmera antiga mexa numa aberta depois

/** A câmera do app só funciona em HTTPS/localhost e com getUserMedia. */
export function cameraDisponivel() {
  return Boolean(window.isSecureContext && navigator.mediaDevices?.getUserMedia);
}

export function fecharCamera() {
  fecharAgora?.();
}

/**
 * Abre a câmera. Resolve com a lista de fotos comprimidas (pode ser vazia).
 * `usarCameraDoCelular` é chamado (dentro do toque) quando o usuário prefere a câmera do Android.
 */
export function abrirCamera({ usarCameraDoCelular } = {}) {
  return new Promise((resolver) => {
    let stream = null;
    let terminado = false;
    let descartado = false;
    const sessao = {};
    sessaoAtual = sessao;
    const pendentes = []; // promessas de compressão, na ordem das fotos
    const prontas = [];

    dialogo.innerHTML = `
      <video class="cam-video" playsinline muted autoplay></video>
      <div class="cam-flash"></div>
      <div class="cam-topo">
        <button type="button" class="vis-botao" data-acao="fechar" aria-label="Fechar câmera">${icone('fechar', { tamanho: 26 })}</button>
        <span class="cam-contador" aria-live="polite"></span>
        <button type="button" class="vis-botao cam-lanterna" data-acao="lanterna" aria-label="Lanterna" aria-pressed="false" hidden>${icone('lanterna', { tamanho: 24 })}</button>
      </div>
      <p class="cam-mensagem" hidden></p>
      <div class="cam-baixo">
        <div class="cam-miniaturas"></div>
        <div class="cam-controles">
          <button type="button" class="cam-nativa" data-acao="nativa">Câmera do celular</button>
          <button type="button" class="cam-disparo" data-acao="disparar" aria-label="Tirar foto" disabled><span></span></button>
          <button type="button" class="botao primario cam-concluir" data-acao="concluir" disabled>Concluir</button>
        </div>
      </div>`;
    const video = dialogo.querySelector('video');
    const flash = dialogo.querySelector('.cam-flash');
    const contador = dialogo.querySelector('.cam-contador');
    const mensagem = dialogo.querySelector('.cam-mensagem');
    const miniaturas = dialogo.querySelector('.cam-miniaturas');
    const disparo = dialogo.querySelector('.cam-disparo');
    const concluir = dialogo.querySelector('.cam-concluir');
    const lanterna = dialogo.querySelector('.cam-lanterna');
    const urls = [];

    const atualizarContador = () => {
      const n = pendentes.length;
      contador.textContent = n ? `${n} foto${n > 1 ? 's' : ''}` : '';
      concluir.disabled = n === 0;
      concluir.textContent = n ? `Concluir (${n})` : 'Concluir';
    };

    const pararVideo = () => {
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      video.srcObject = null;
      disparo.disabled = true;
    };

    const ligarVideo = async () => {
      mensagem.hidden = true;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          // Pede a maior resolução que a câmera der (a foto final é reduzida para 1280px).
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
        });
        if (terminado) { pararVideo(); return; }
        video.srcObject = stream;
        await video.play().catch(() => {});
        const trilha = stream.getVideoTracks()[0];
        const capacidades = trilha.getCapabilities?.() || {};
        if (capacidades.focusMode?.includes('continuous')) {
          trilha.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
        }
        lanterna.hidden = !capacidades.torch;
        lanterna.setAttribute('aria-pressed', 'false');
        disparo.disabled = false;
      } catch (e) {
        mensagem.hidden = false;
        mensagem.textContent = e?.name === 'NotAllowedError'
          ? 'Sem permissão para usar a câmera. Libere a câmera para este site nas configurações do Chrome, ou use "Câmera do celular".'
          : 'Não foi possível abrir a câmera. Use "Câmera do celular".';
      }
    };

    const tirarFoto = async () => {
      if (!stream || !video.videoWidth) return;
      // Efeito visual de disparo.
      flash.classList.remove('ativo');
      void flash.offsetWidth;
      flash.classList.add('ativo');
      navigator.vibrate?.(30);
      const quadro = createImageBitmap(video);
      const indice = pendentes.length;
      const promessa = quadro.then(comprimirFonte).then((foto) => {
        prontas[indice] = foto;
        const url = URL.createObjectURL(foto.miniatura);
        urls.push(url);
        const img = document.createElement('img');
        img.src = url;
        img.alt = `Foto ${indice + 1}`;
        miniaturas.append(img);
        miniaturas.scrollLeft = miniaturas.scrollWidth;
      });
      pendentes.push(promessa.catch((e) => { avisar(mensagemDeErro(e), 'erro', 5000); }));
      atualizarContador();
    };

    const terminar = async () => {
      if (terminado) return;
      terminado = true;
      if (fecharAgora === terminar) fecharAgora = null;
      document.removeEventListener('visibilitychange', aoMudarVisibilidade);
      pararVideo();
      concluir.disabled = true;
      concluir.textContent = 'Preparando…';
      await Promise.all(pendentes);
      urls.forEach((u) => URL.revokeObjectURL(u));
      if (sessaoAtual === sessao) {
        if (dialogo.open) dialogo.close();
        dialogo.innerHTML = '';
      }
      resolver(descartado ? [] : prontas.filter(Boolean));
    };

    const descartarOuFechar = async () => {
      const n = pendentes.length;
      if (n && !(await confirmar(`Descartar ${n === 1 ? 'a foto tirada' : `as ${n} fotos tiradas`}?`, { ok: 'Descartar', perigo: true }))) return;
      descartado = true;
      terminar();
    };

    // O Android desliga a câmera quando o app vai para segundo plano: religa ao voltar.
    const aoMudarVisibilidade = () => {
      if (document.hidden) pararVideo();
      else if (!terminado) ligarVideo();
    };
    document.addEventListener('visibilitychange', aoMudarVisibilidade);

    dialogo.onclick = async (e) => {
      const acao = e.target.closest('[data-acao]')?.dataset.acao;
      if (acao === 'disparar') tirarFoto();
      if (acao === 'concluir') terminar();
      if (acao === 'fechar') descartarOuFechar();
      if (acao === 'nativa') {
        usarCameraDoCelular?.(); // precisa acontecer dentro do toque
        terminar(); // fotos já tiradas aqui são mantidas
      }
      if (acao === 'lanterna') {
        const ligar = lanterna.getAttribute('aria-pressed') !== 'true';
        try {
          await stream?.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: ligar }] });
          lanterna.setAttribute('aria-pressed', String(ligar));
        } catch {
          avisar('Não foi possível usar a lanterna.', 'erro');
        }
      }
    };
    // Botão voltar do Android / Esc: mesmo comportamento do X.
    dialogo.oncancel = (e) => { e.preventDefault(); descartarOuFechar(); };

    // Troca de tela com a câmera aberta: mantém as fotos já tiradas.
    fecharAgora = terminar;
    atualizarContador();
    dialogo.showModal();
    ligarVideo();
  });
}
