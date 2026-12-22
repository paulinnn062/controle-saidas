// Câmera dentro do app, em modo sequência: o visor fica aberto e cada toque no disparador
// captura uma foto na hora (sem a tela de confirmação da câmera do Android).
// A foto é tirada com ImageCapture.takePhoto() — o mesmo caminho de "foto" da câmera do Android,
// com a resolução cheia do sensor. Sem ImageCapture (ou se falhar), usa o quadro do vídeo, que tem
// qualidade bem menor. Depois passa pela mesma compressão das outras fotos (js/fotos.js).

import { comprimirFonte } from './fotos.js';
import { ordenarLentesTraseiras } from './lentes.js';
import { icone } from './icones.js';
import { avisar, confirmar, mensagemDeErro } from './ui.js';

const dialogo = document.getElementById('camera');
let fecharAgora = null; // encerra a câmera aberta (usado ao trocar de tela)
let sessaoAtual = null; // evita que o fim de uma câmera antiga mexa numa aberta depois
// Lente traseira escolhida (deviceId). Fica na memória enquanto o app está aberto.
let lenteEscolhida = null;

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
        <div class="cam-topo-dir">
        <button type="button" class="vis-botao cam-lente" data-acao="lente" aria-label="Trocar lente" hidden></button>
        <button type="button" class="vis-botao cam-lanterna" data-acao="lanterna" aria-label="Lanterna" aria-pressed="false" hidden>${icone('lanterna', { tamanho: 24 })}</button>
        </div>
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
    const botaoLente = dialogo.querySelector('.cam-lente');
    let lentes = null; // câmeras traseiras, da principal para as outras
    const urls = [];
    let capturador = null; // { ic: ImageCapture, config } da trilha atual
    let filaCaptura = Promise.resolve(); // takePhoto não aceita duas fotos ao mesmo tempo

    const atualizarContador = () => {
      const n = pendentes.length;
      contador.textContent = n ? `${n} foto${n > 1 ? 's' : ''}` : '';
      concluir.disabled = n === 0;
      concluir.textContent = n ? `Concluir (${n})` : 'Concluir';
    };

    const pararVideo = () => {
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      capturador = null;
      video.srcObject = null;
      disparo.disabled = true;
    };

    const ligarVideo = async () => {
      mensagem.hidden = true;
      try {
        stream = await abrirLente(lenteEscolhida).catch((e) => {
          if (!lenteEscolhida || e?.name === 'NotAllowedError') throw e;
          lenteEscolhida = null; // a lente salva sumiu: volta ao padrão
          return abrirLente(null);
        });
        if (terminado) { pararVideo(); return; }
        // O Chrome às vezes abre a grande-angular (imagem "sem zoom" e sem foco de perto).
        // Na primeira vez, escolhe a câmera traseira principal e reabre nela.
        lentes ??= await listarLentesTraseiras();
        if (terminado) { pararVideo(); return; }
        if (!lenteEscolhida && lentes.length) {
          lenteEscolhida = lentes[0].deviceId;
          if (stream.getVideoTracks()[0].getSettings().deviceId !== lenteEscolhida) {
            stream.getTracks().forEach((t) => t.stop());
            stream = await abrirLente(lenteEscolhida);
            if (terminado) { pararVideo(); return; }
          }
        }
        const posicao = lentes.findIndex((l) => l.deviceId === lenteEscolhida);
        botaoLente.hidden = lentes.length < 2;
        botaoLente.textContent = `${posicao + 1}/${lentes.length}`;
        botaoLente.setAttribute('aria-label', `Trocar lente (lente ${posicao + 1} de ${lentes.length})`);
        video.srcObject = stream;
        await video.play().catch(() => {});
        const trilha = stream.getVideoTracks()[0];
        const capacidades = trilha.getCapabilities?.() || {};
        if (capacidades.focusMode?.includes('continuous')) {
          trilha.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
        }
        capturador = await prepararCaptura(trilha);
        if (terminado || !stream) return;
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
      const comLanterna = lanterna.getAttribute('aria-pressed') === 'true';
      const quadro = filaCaptura.then(() => capturar(video, capturador, comLanterna));
      filaCaptura = quadro.catch(() => {});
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
      disparo.disabled = true;
      concluir.disabled = true;
      // Espera as fotos que ainda estão sendo tiradas antes de desligar a câmera.
      if (!descartado) await filaCaptura;
      pararVideo();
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
      if (acao === 'lente' && lentes?.length > 1) {
        const atual = lentes.findIndex((l) => l.deviceId === lenteEscolhida);
        lenteEscolhida = lentes[(atual + 1) % lentes.length].deviceId;
        botaoLente.disabled = true;
        disparo.disabled = true;
        await filaCaptura; // termina as fotos em andamento antes de trocar
        pararVideo();
        if (!terminado) await ligarVideo();
        botaoLente.disabled = false;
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
    // Voltar repetido: o Chrome pode fechar o diálogo mesmo com preventDefault. Desliga a câmera
    // e mantém as fotos já tiradas.
    dialogo.onclose = () => { if (!dialogo.open) terminar(); };

    // Troca de tela com a câmera aberta: mantém as fotos já tiradas.
    fecharAgora = terminar;
    atualizarContador();
    dialogo.showModal();
    ligarVideo();
  });
}

/** Prepara o ImageCapture com a maior resolução de foto que a câmera oferece. */
async function prepararCaptura(trilha) {
  if (typeof window.ImageCapture !== 'function') return null;
  try {
    const ic = new window.ImageCapture(trilha);
    const cap = await ic.getPhotoCapabilities();
    const config = {};
    if (cap.imageWidth?.max && cap.imageHeight?.max) {
      config.imageWidth = cap.imageWidth.max;
      config.imageHeight = cap.imageHeight.max;
    }
    if (cap.fillLightMode?.includes('off')) config.fillLightMode = 'off'; // sem flash automático
    return { ic, config };
  } catch {
    return null;
  }
}

/** Tira a foto (ImageCapture) ou, se não der, pega o quadro do vídeo. */
async function capturar(video, capturador, comLanterna) {
  const paisagemNoVisor = video.videoWidth > video.videoHeight;
  if (capturador) {
    const { ic, config } = capturador;
    // Com a lanterna ligada não mexe no flash (alguns celulares apagariam a lanterna).
    const { fillLightMode, ...semFlash } = config;
    const tentativas = [comLanterna ? semFlash : config, {}];
    for (const ajustes of tentativas) {
      try {
        const blob = await ic.takePhoto(ajustes);
        const foto = await createImageBitmap(blob, { imageOrientation: 'from-image' });
        // Alguns aparelhos entregam a foto deitada em relação ao visor: gira para ficar igual.
        return (foto.width > foto.height) === paisagemNoVisor ? foto : girar90(foto);
      } catch {
        // tenta sem ajustes; depois cai no quadro do vídeo
      }
    }
  }
  return createImageBitmap(video);
}

function girar90(foto) {
  const canvas = document.createElement('canvas');
  canvas.width = foto.height;
  canvas.height = foto.width;
  const ctx = canvas.getContext('2d');
  ctx.translate(canvas.width, 0);
  ctx.rotate(Math.PI / 2); // sentido horário
  ctx.drawImage(foto, 0, 0);
  foto.close?.();
  return canvas;
}

function abrirLente(deviceId) {
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'environment' } }),
      // Resolução alta para o visor e para o caso sem ImageCapture (a foto final é reduzida para 1920px).
      width: { ideal: 3840 },
      height: { ideal: 2160 },
    },
  });
}

async function listarLentesTraseiras() {
  try {
    return ordenarLentesTraseiras(await navigator.mediaDevices.enumerateDevices());
  } catch {
    return [];
  }
}
