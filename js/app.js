// Telas e navegação do app.
import { APP_VERSION } from './version.js';
import {
  abrirDB, criarPedido, listarPedidos, obterPedido, atualizarPedido, excluirPedido,
  adicionarFotos, removerFoto, listarFotos, obterMiniaturas, darBaixa, desfazerBaixa,
} from './db.js';
import { STATUS, filtrarPedidos, contarPorStatus, formatarDataHora, formatarNumero } from './pedidos.js';
import { comprimirFoto, fotoParaPdf } from './fotos.js';
import { montarPdfSaidas, nomeDoPdf } from './pdf.js';
import { cameraDisponivel, abrirCamera, fecharCamera } from './camera.js';
import { esc, avisar, confirmar, mensagemDeErro } from './ui.js';
import { iniciarServiceWorker, instalacao } from './atualizacao.js';
import { icone } from './icones.js';
import { gerarBackup, lerBackup, importarBackup, nomeDoArquivo } from './backup.js';
import {
  ESTADO_INICIAL, zoomNoPonto, limitarPosicao, aplicarPinca, alternarToqueDuplo, arredondarFim,
} from './zoom.js';

const tela = document.getElementById('tela');
let db = null;

// Estado da lista (mantido ao ir e voltar dos detalhes).
const estado = { aba: STATUS.PENDENTE, busca: '' };

// Rascunho da nova saída: fica em memória até salvar ou limpar.
const rascunhoVazio = () => ({ cliente: '', descricao: '', fotos: [] });
let rascunho = rascunhoVazio();
// Lotes de fotos do rascunho ainda sendo comprimidos. Fica fora da tela porque o usuário pode
// sair e voltar durante o preparo; "Salvar" só libera quando chega a zero.
let lotesEmPreparo = 0;
let atualizarFotosRascunho = () => {}; // redesenha as fotos no formulário aberto

// Pedidos marcados para o PDF (mantidos ao ir e voltar).
const selecaoPdf = new Set();

// Evita que uma tela antiga sobrescreva a atual quando a navegação é rápida.
let rotaAtual = 0;

/* ---------- URLs temporárias das imagens (liberadas a cada troca de tela) ---------- */
const urlsAtivas = new Set();
function urlDe(blob) {
  const u = URL.createObjectURL(blob);
  urlsAtivas.add(u);
  return u;
}
function liberarUrls() {
  for (const u of urlsAtivas) URL.revokeObjectURL(u);
  urlsAtivas.clear();
}

const temRascunho = () =>
  Boolean(rascunho.cliente.trim() || rascunho.descricao.trim() || rascunho.fotos.length);

async function iniciar() {
  iniciarServiceWorker({ temRascunho });
  window.addEventListener('instalacao-mudou', () => {
    const botao = document.getElementById('instalar');
    if (botao) botao.hidden = !instalacao.disponivel;
  });
  try {
    db = await abrirDB();
  } catch (e) {
    tela.innerHTML = `<div class="erro grande-margem"><strong>Não foi possível abrir o banco de dados.</strong><br>${esc(mensagemDeErro(e))}</div>`;
    return;
  }
  pedirArmazenamentoPersistente();
  window.addEventListener('hashchange', rotear);
  rotear();
}

async function pedirArmazenamentoPersistente() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch {
    // Sem suporte: segue normalmente.
  }
}

async function rotear() {
  const vez = ++rotaAtual;
  const partes = (location.hash || '#/').replace(/^#\/?/, '').split('/');
  const id = partes[1] ? decodeURIComponent(partes[1]) : null;
  fecharVisualizador();
  fecharCamera();
  liberarUrls();
  window.scrollTo(0, 0);
  try {
    if (partes[0] === 'novo') return await telaFormulario(vez, null);
    if (partes[0] === 'backup') return await telaBackup(vez);
    if (partes[0] === 'pdf') return await telaPdf(vez);
    if (partes[0] === 'pedido' && id) {
      if (partes[2] === 'editar') return await telaFormulario(vez, id);
      return await telaDetalhes(vez, id);
    }
    return await telaLista(vez);
  } catch (e) {
    if (vez !== rotaAtual) return;
    tela.innerHTML = `
      ${barra('Erro', '#/')}
      <div class="erro grande-margem">${esc(mensagemDeErro(e))}</div>`;
  }
}

function barra(titulo, voltarPara = null, extra = '') {
  return `
    <header class="barra">
      ${voltarPara ? `<a class="voltar" href="${voltarPara}" aria-label="Voltar">${icone('voltar', { tamanho: 26 })}</a>` : ''}
      <h1>${esc(titulo)}</h1>
      ${extra}
    </header>`;
}

/** Número curto antes do nome do cliente ("#014"). */
function numeroHtml(p) {
  const n = formatarNumero(p.numero);
  return n ? `<span class="numero">${n}</span> ` : '';
}

function seloStatus(status) {
  return status === STATUS.BAIXADO
    ? '<span class="selo ok">Baixado</span>'
    : '<span class="selo pendente">Pendente</span>';
}

/* ---------------- Seleção e compressão de fotos ---------------- */

function botoesFoto() {
  // Câmera do app (modo sequência) quando possível; a câmera do Android fica como alternativa
  // (input escondido, aberto pelo botão "Câmera do celular" dentro da câmera do app).
  const camera = cameraDisponivel()
    ? `<button type="button" class="botao" data-camera>${icone('camera')} Câmera</button>
       <input type="file" accept="image/*" capture="environment" hidden data-entrada-foto data-camera-celular>`
    : `<label class="botao"><input type="file" accept="image/*" capture="environment" hidden data-entrada-foto>${icone('camera')} Câmera</label>`;
  return `
    <div class="botoes-foto">
      ${camera}
      <label class="botao"><input type="file" accept="image/*" multiple hidden data-entrada-foto>${icone('galeria')} Galeria</label>
    </div>
    <p class="progresso-fotos" data-progresso hidden></p>`;
}

/**
 * Liga os botões de câmera/galeria. Quando o usuário escolhe arquivos, comprime um a um
 * e chama aoConcluir(fotosComprimidas). Erros de uma foto não impedem as outras.
 */
function ligarBotoesFoto(raiz, { aoIniciar, aoConcluir }) {
  const progresso = raiz.querySelector('[data-progresso]');
  raiz.querySelector('[data-camera]')?.addEventListener('click', async () => {
    const celular = raiz.querySelector('[data-camera-celular]');
    const prontas = await abrirCamera({ usarCameraDoCelular: () => celular.click() });
    if (!prontas.length) return;
    aoIniciar?.();
    await aoConcluir(prontas);
  });
  raiz.querySelectorAll('[data-entrada-foto]').forEach((entrada) => {
    entrada.addEventListener('change', async () => {
      const arquivos = [...entrada.files];
      entrada.value = ''; // permite escolher a mesma foto de novo
      if (!arquivos.length) return;
      aoIniciar?.();
      const prontas = [];
      const erros = [];
      for (let i = 0; i < arquivos.length; i++) {
        progresso.hidden = false;
        progresso.textContent = `Preparando foto ${i + 1} de ${arquivos.length}…`;
        try {
          prontas.push(await comprimirFoto(arquivos[i]));
        } catch (e) {
          erros.push(e.message);
        }
      }
      progresso.hidden = true;
      if (erros.length) avisar(erros.join(' '), 'erro', 6000);
      await aoConcluir(prontas);
    });
  });
}

/* ---------------- Lista ---------------- */

async function telaLista(vez) {
  const todos = await listarPedidos(db);
  const miniaturas = await obterMiniaturas(db, todos);
  if (vez !== rotaAtual) return;
  const cont = contarPorStatus(todos);

  tela.innerHTML = `
    <header class="barra barra-inicio">
      <div class="marca">
        <h1>Controle de Saídas</h1>
        <span class="versao">v${esc(APP_VERSION)}</span>
      </div>
      <button type="button" id="instalar" class="botao-icone" aria-label="Instalar na tela inicial" ${instalacao.disponivel ? '' : 'hidden'}>
        ${icone('baixar')}<span>Instalar</span>
      </button>
      <a href="#/pdf" class="botao-icone" aria-label="Enviar PDF dos pendentes">${icone('arquivo')}<span>PDF</span></a>
      <a href="#/backup" class="botao-icone" aria-label="Backup">${icone('backup')}<span>Backup</span></a>
    </header>
    <div class="fixo-topo">
      <nav class="abas" role="tablist">
        <button role="tab" data-aba="${STATUS.PENDENTE}">Pendentes <span class="contador">${cont.pendente}</span></button>
        <button role="tab" data-aba="${STATUS.BAIXADO}">Baixados (OK) <span class="contador">${cont.baixado}</span></button>
      </nav>
      <label class="busca">
        ${icone('busca', { tamanho: 20 })}
        <input id="busca" type="search" placeholder="Buscar nº, cliente ou descrição"
               autocomplete="off" enterkeyhint="search" aria-label="Buscar" value="${esc(estado.busca)}">
      </label>
    </div>
    <ul id="lista" class="lista"></ul>
    <div class="acoes-rodape">
      <a href="#/novo" class="botao primario grande">${icone('mais', { tamanho: 24 })} Nova saída</a>
    </div>`;

  const lista = tela.querySelector('#lista');
  const abas = tela.querySelectorAll('[data-aba]');
  const urlsMini = new Map();
  for (const [pid, blob] of miniaturas) urlsMini.set(pid, urlDe(blob));

  const desenhar = () => {
    abas.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.aba === estado.aba)));
    const itens = filtrarPedidos(todos, { status: estado.aba, busca: estado.busca });
    if (!itens.length) {
      const vazio = estado.busca
        ? `Nada encontrado para “${esc(estado.busca)}”.`
        : estado.aba === STATUS.PENDENTE
          ? 'Nenhuma saída pendente. Toque em “Nova saída” para registrar.'
          : 'Nenhum pedido baixado ainda.';
      lista.innerHTML = `<li class="vazio">${vazio}</li>`;
      return;
    }
    lista.innerHTML = itens.map((p) => cardPedido(p, urlsMini.get(p.id))).join('');
  };

  tela.querySelector('#instalar').addEventListener('click', () => instalacao.pedir());

  abas.forEach((b) => b.addEventListener('click', () => {
    estado.aba = b.dataset.aba;
    desenhar();
  }));
  tela.querySelector('#busca').addEventListener('input', (e) => {
    estado.busca = e.target.value;
    desenhar();
  });
  desenhar();
}

function cardPedido(p, urlMiniatura) {
  const qtdFotos = p.fotoIds?.length ?? 0;
  const data = p.status === STATUS.BAIXADO ? p.baixadoEm : p.criadoEm;
  const mini = urlMiniatura
    ? `<img class="miniatura" src="${urlMiniatura}" alt="" loading="lazy">`
    : `<div class="miniatura sem-foto">${icone('caixa', { tamanho: 28 })}</div>`;
  return `
    <li>
      <a class="card ${p.status}" href="#/pedido/${encodeURIComponent(p.id)}">
        ${mini}
        <div class="card-info">
          <strong class="cliente">${numeroHtml(p)}${esc(p.cliente)}</strong>
          <p class="resumo">${p.descricao ? esc(p.descricao) : '<span class="apagado">Sem descrição</span>'}</p>
          <div class="card-rodape">
            <span class="dado">${icone('relogio', { tamanho: 15 })}${esc(formatarDataHora(data))}</span>
            <span class="dado">${icone('camera', { tamanho: 15 })}${qtdFotos}</span>
            ${seloStatus(p.status)}
          </div>
        </div>
      </a>
    </li>`;
}

/* ---------------- Nova saída / Editar ---------------- */

async function telaFormulario(vez, id) {
  const editando = Boolean(id);
  let original = null;
  if (editando) {
    original = await obterPedido(db, id);
    if (vez !== rotaAtual) return;
    if (!original) return telaNaoEncontrado();
  }
  const valores = editando ? { cliente: original.cliente, descricao: original.descricao } : rascunho;
  const voltar = editando ? `#/pedido/${encodeURIComponent(id)}` : '#/';

  tela.innerHTML = `
    ${barra(editando ? 'Editar pedido' : 'Nova saída', voltar)}
    <form id="form" class="formulario" novalidate>
      ${!editando ? `
        <span class="rotulo">Fotos</span>
        <div id="fotos-rascunho" class="grade-fotos pequena"></div>
        ${botoesFoto()}` : ''}
      <label for="cliente">Cliente <span class="obrigatorio">obrigatório</span></label>
      <input id="cliente" name="cliente" type="text" autocomplete="off" autocapitalize="words"
             enterkeyhint="next" value="${esc(valores.cliente)}">
      <label for="descricao">Descrição</label>
      <textarea id="descricao" name="descricao" rows="5" autocapitalize="sentences"
                placeholder="O que saiu, quantidades, observações…">${esc(valores.descricao)}</textarea>
      <div id="erro" class="erro" role="alert" hidden></div>
      <div class="acoes-rodape">
        ${!editando ? '<button type="button" id="limpar" class="botao">Limpar</button>' : ''}
        <button type="submit" id="salvar" class="botao primario grande">${editando ? 'Salvar alterações' : 'Salvar saída'}</button>
      </div>
    </form>`;

  const form = tela.querySelector('#form');
  const campoCliente = form.querySelector('#cliente');
  const campoDescricao = form.querySelector('#descricao');
  const caixaErro = form.querySelector('#erro');
  const botaoSalvar = form.querySelector('#salvar');

  const mostrarErro = (msg) => {
    caixaErro.textContent = msg;
    caixaErro.hidden = !msg;
  };
  const lerCampos = () => ({ cliente: campoCliente.value, descricao: campoDescricao.value });

  if (!editando) {
    const grade = form.querySelector('#fotos-rascunho');
    const desenharFotos = () => {
      grade.innerHTML = rascunho.fotos.map((f, i) => `
        <div class="foto-item">
          <img src="${urlDe(f.miniatura || f.blob)}" alt="Foto ${i + 1}">
          <button type="button" class="remover-foto" data-remover="${i}" aria-label="Tirar foto ${i + 1}">${icone('fechar', { tamanho: 16 })}</button>
        </div>`).join('');
      grade.hidden = !rascunho.fotos.length;
    };
    atualizarFotosRascunho = () => {
      if (!form.isConnected) return; // já saiu do formulário: as fotos ficam no rascunho
      botaoSalvar.disabled = lotesEmPreparo > 0;
      desenharFotos();
    };
    grade.addEventListener('click', (e) => {
      const botao = e.target.closest('[data-remover]');
      if (!botao) return;
      // Foto ainda não salva: tira só do rascunho.
      rascunho.fotos.splice(Number(botao.dataset.remover), 1);
      desenharFotos();
    });
    ligarBotoesFoto(form, {
      aoIniciar: () => { lotesEmPreparo++; botaoSalvar.disabled = true; },
      aoConcluir: async (prontas) => {
        rascunho.fotos.push(...prontas);
        lotesEmPreparo--;
        atualizarFotosRascunho();
      },
    });
    atualizarFotosRascunho();

    form.addEventListener('input', () => { Object.assign(rascunho, lerCampos()); });
    form.querySelector('#limpar').addEventListener('click', async () => {
      const { cliente, descricao } = lerCampos();
      const temAlgo = cliente.trim() || descricao.trim() || rascunho.fotos.length;
      if (temAlgo && !(await confirmar('Apagar o que foi digitado e as fotos escolhidas?', { ok: 'Limpar', perigo: true }))) return;
      rascunho = rascunhoVazio();
      campoCliente.value = '';
      campoDescricao.value = '';
      desenharFotos();
      mostrarErro('');
    });
  }
  campoCliente.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); campoDescricao.focus(); }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!editando && lotesEmPreparo) return;
    mostrarErro('');
    const dados = lerCampos();
    if (!dados.cliente.trim()) {
      mostrarErro('Informe o nome do cliente.');
      campoCliente.focus();
      return;
    }
    if (editando) {
      const mudou = dados.cliente.trim() !== original.cliente || dados.descricao.trim() !== (original.descricao ?? '');
      if (!mudou) { location.hash = voltar; return; }
      if (!(await confirmar('Salvar as alterações deste pedido?', { ok: 'Salvar' }))) return;
    }
    botaoSalvar.disabled = true;
    try {
      if (editando) {
        await atualizarPedido(db, id, dados);
        avisar('Alterações salvas');
        location.replace(voltar);
      } else {
        await criarPedido(db, dados, new Date(), rascunho.fotos);
        rascunho = rascunhoVazio();
        estado.aba = STATUS.PENDENTE;
        avisar('Saída salva como pendente');
        location.replace('#/');
      }
    } catch (erro) {
      // Nada é apagado: campos e fotos continuam para tentar de novo.
      mostrarErro(mensagemDeErro(erro));
      botaoSalvar.disabled = false;
    }
  });
}

/* ---------------- Detalhes ---------------- */

async function telaDetalhes(vez, id) {
  const p = await obterPedido(db, id);
  if (vez !== rotaAtual) return;
  if (!p) return telaNaoEncontrado();
  const fotos = await listarFotos(db, p);
  if (vez !== rotaAtual) return;
  const urls = fotos.map((f) => urlDe(f.blob));
  const pendente = p.status === STATUS.PENDENTE;

  tela.innerHTML = `
    ${barra(formatarNumero(p.numero) ? `Pedido ${formatarNumero(p.numero)}` : 'Pedido', '#/')}
    <section class="detalhes ${p.status}">
      <div class="cabecalho-pedido">
        ${seloStatus(p.status)}
        <h2 class="cliente-grande">${numeroHtml(p)}${esc(p.cliente)}</h2>
        <p class="descricao-completa">${p.descricao ? esc(p.descricao) : '<span class="apagado">Sem descrição</span>'}</p>
      </div>
      <dl class="datas">
        <div><dt>Saída</dt><dd>${esc(formatarDataHora(p.criadoEm))}</dd></div>
        <div><dt>Baixa</dt><dd>${esc(formatarDataHora(p.baixadoEm))}</dd></div>
      </dl>

      <h3 class="rotulo">Fotos · ${fotos.length}</h3>
      ${fotos.length ? `
        <div class="grade-fotos">
          ${fotos.map((f, i) => `
            <div class="foto-item">
              <button type="button" class="abrir-foto" data-abrir="${i}" aria-label="Ampliar foto ${i + 1}">
                <img src="${urls[i]}" alt="Foto ${i + 1}">
              </button>
              <button type="button" class="remover-foto" data-remover="${esc(f.id)}" aria-label="Remover foto ${i + 1}">${icone('lixeira', { tamanho: 18 })}</button>
            </div>`).join('')}
        </div>` : '<p class="apagado">Nenhuma foto.</p>'}
      <div id="anexar" class="anexar">
        <span class="rotulo">Anexar fotos</span>
        ${botoesFoto()}
      </div>

      <div class="lista-acoes">
        <a class="linha-acao" href="#/pedido/${encodeURIComponent(p.id)}/editar">${icone('lapis')}<span>Editar cliente e descrição</span>${icone('avancar', { tamanho: 18, classe: 'seta' })}</a>
        <button type="button" id="excluir" class="linha-acao perigo">${icone('lixeira')}<span>Excluir pedido</span></button>
      </div>
    </section>
    <div class="acoes-rodape">
      ${pendente
        ? `<button type="button" id="baixa" class="botao sucesso grande">${icone('check', { tamanho: 24 })} Dar Baixa (OK)</button>`
        : `<button type="button" id="desfazer" class="botao grande">${icone('desfazer')} Desfazer baixa</button>`}
    </div>`;

  const recarregar = () => { if (vez === rotaAtual) rotear(); };

  // Ampliar e remover fotos
  tela.querySelector('.grade-fotos')?.addEventListener('click', async (e) => {
    const abrir = e.target.closest('[data-abrir]');
    if (abrir) return abrirVisualizador(urls, Number(abrir.dataset.abrir));
    const remover = e.target.closest('[data-remover]');
    if (!remover) return;
    if (!(await confirmar('Remover esta foto do pedido? Isso não pode ser desfeito.', { titulo: 'Remover foto', ok: 'Remover', perigo: true }))) return;
    try {
      await removerFoto(db, p.id, remover.dataset.remover);
      avisar('Foto removida');
      recarregar();
    } catch (erro) {
      avisar(mensagemDeErro(erro), 'erro', 5000);
    }
  });

  // Anexar fotos depois
  const anexar = tela.querySelector('#anexar');
  ligarBotoesFoto(anexar, {
    aoIniciar: () => anexar.classList.add('ocupado'),
    aoConcluir: async (prontas) => {
      anexar.classList.remove('ocupado');
      if (!prontas.length) return;
      const n = prontas.length;
      if (!(await confirmar(`Anexar ${n} foto${n > 1 ? 's' : ''} a este pedido?`, { ok: 'Anexar' }))) return;
      // Fotos da câmera do app só existem na memória: se falhar, deixa tentar de novo.
      for (;;) {
        try {
          await adicionarFotos(db, p.id, prontas);
          avisar(n > 1 ? `${n} fotos anexadas` : 'Foto anexada');
          recarregar();
          return;
        } catch (erro) {
          if (!(await confirmar(mensagemDeErro(erro), {
            titulo: 'Fotos não anexadas', ok: 'Tentar de novo', cancelar: 'Descartar fotos',
          }))) return;
        }
      }
    },
  });

  // Dar baixa
  tela.querySelector('#baixa')?.addEventListener('click', async () => {
    const ok = await confirmar(
      `Confirmar a baixa do pedido de “${p.cliente}”? Faça isso depois de lançar a saída no sistema.`,
      { titulo: 'Dar baixa', ok: 'Dar baixa', sucesso: true },
    );
    if (!ok) return;
    try {
      await darBaixa(db, p.id);
      avisar('Baixa registrada com sucesso');
      location.replace('#/');
    } catch (erro) {
      avisar(mensagemDeErro(erro), 'erro', 5000);
    }
  });

  // Desfazer baixa
  tela.querySelector('#desfazer')?.addEventListener('click', async () => {
    const ok = await confirmar('Desfazer a baixa? O pedido volta para Pendentes.', { titulo: 'Desfazer baixa', ok: 'Desfazer' });
    if (!ok) return;
    try {
      await desfazerBaixa(db, p.id);
      avisar('Baixa desfeita. Pedido voltou para Pendentes.', 'info');
      recarregar();
    } catch (erro) {
      avisar(mensagemDeErro(erro), 'erro', 5000);
    }
  });

  // Excluir
  tela.querySelector('#excluir').addEventListener('click', async () => {
    const ok = await confirmar(
      `Excluir o pedido de “${p.cliente}”? As fotos dele também serão apagadas. Isso não pode ser desfeito.`,
      { titulo: 'Excluir pedido', ok: 'Excluir', perigo: true },
    );
    if (!ok) return;
    try {
      await excluirPedido(db, p.id);
      avisar('Pedido excluído');
      location.replace('#/');
    } catch (erro) {
      avisar(mensagemDeErro(erro), 'erro', 5000);
    }
  });
}

/* ---------------- Backup ---------------- */

async function telaBackup(vez) {
  const todos = await listarPedidos(db);
  const armazenamento = await infoArmazenamento();
  if (vez !== rotaAtual) return;
  const pendentes = todos.filter((p) => p.status === STATUS.PENDENTE);
  const qtdFotos = pendentes.reduce((n, p) => n + (p.fotoIds?.length ?? 0), 0);
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

  tela.innerHTML = `
    ${barra('Backup', '#/')}
    <section class="detalhes">
      <div class="cartao">
        <h2>Exportar pendentes</h2>
        <p>${plural(pendentes.length, 'pedido pendente', 'pedidos pendentes')} e ${plural(qtdFotos, 'foto', 'fotos')}
           vão para um único arquivo. Os baixados não entram.</p>
        ${pendentes.length ? `
          <button type="button" id="gerar" class="botao primario grande">Gerar backup</button>
          <div id="pronto" class="pronto" hidden>
            <p id="pronto-info"></p>
            ${navigator.canShare ? `<button type="button" id="compartilhar" class="botao primario grande">${icone('compartilhar')} Enviar (WhatsApp, Drive…)</button>` : ''}
            <button type="button" id="baixar" class="botao ${navigator.canShare ? '' : 'primario grande'}">${icone('baixar')} Salvar arquivo no celular</button>
          </div>` : '<p class="apagado">Nenhum pedido pendente para exportar.</p>'}
      </div>

      <div class="cartao">
        <h2>Importar backup</h2>
        <p>Pedidos que já existem no app são ignorados: nada é duplicado nem sobrescrito.</p>
        <label class="botao grande">
          <input type="file" id="arquivo" accept=".json,.txt,application/json,text/plain" hidden>
          ${icone('arquivo')} Escolher arquivo de backup
        </label>
        <div id="resultado" class="resultado" hidden></div>
      </div>

      <p class="rodape-info">${esc(armazenamento)}<br>Controle de Saídas v${esc(APP_VERSION)}</p>
    </section>`;

  // Exportar
  let backupPronto = null;
  const gerar = tela.querySelector('#gerar');
  gerar?.addEventListener('click', async () => {
    gerar.disabled = true;
    gerar.textContent = 'Gerando…';
    try {
      const agora = new Date();
      const r = await gerarBackup(db, agora);
      if (vez !== rotaAtual) return; // saiu da tela enquanto gerava
      backupPronto = { ...r, agora };
      tela.querySelector('#pronto-info').textContent =
        `Pronto: ${plural(r.quantidadePedidos, 'pedido', 'pedidos')}, ${plural(r.quantidadeFotos, 'foto', 'fotos')}, ${formatarTamanho(r.blob.size)}.`;
      tela.querySelector('#pronto').hidden = false;
      gerar.hidden = true;
    } catch (erro) {
      avisar(mensagemDeErro(erro), 'erro', 6000);
      gerar.disabled = false;
      gerar.textContent = 'Gerar backup';
    }
  });
  tela.querySelector('#compartilhar')?.addEventListener('click', async () => {
    try {
      const ok = await compartilharArquivo(backupPronto.blob, backupPronto.agora);
      if (ok === null) avisar('Este navegador não deixa compartilhar arquivos. Use “Salvar arquivo”.', 'info', 5000);
    } catch (erro) {
      avisar(mensagemDeErro(erro), 'erro', 9000);
    }
  });
  tela.querySelector('#baixar')?.addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = urlDe(backupPronto.blob);
    a.download = nomeDoArquivo(backupPronto.agora, 'json');
    document.body.append(a);
    a.click();
    a.remove();
    avisar('Arquivo salvo em Downloads');
  });

  // Importar
  const entrada = tela.querySelector('#arquivo');
  const resultado = tela.querySelector('#resultado');
  entrada.addEventListener('change', async () => {
    const arquivo = entrada.files[0];
    entrada.value = '';
    if (!arquivo) return;
    resultado.hidden = true;
    try {
      const dados = await lerBackup(arquivo);
      const nFotos = dados.pedidos.reduce((n, p) => n + (Array.isArray(p?.fotos) ? p.fotos.length : 0), 0);
      const ok = await confirmar(
        `Backup de ${formatarDataHora(dados.exportadoEm)} com ${plural(dados.pedidos.length, 'pedido', 'pedidos')} e ${plural(nFotos, 'foto', 'fotos')}. `
        + 'Pedidos que já existem no app serão ignorados.',
        { titulo: 'Importar backup?', ok: 'Importar' },
      );
      if (!ok) return;
      const r = await importarBackup(db, dados);
      resultado.className = 'resultado sucesso';
      resultado.innerHTML = `
        <strong>Importação concluída</strong>
        <ul>
          <li>${plural(r.importados, 'pedido importado', 'pedidos importados')} (${plural(r.fotos, 'foto', 'fotos')})</li>
          <li>${plural(r.jaExistiam, 'já existia no app (ignorado)', 'já existiam no app (ignorados)')}</li>
          ${r.invalidos ? `<li>${plural(r.invalidos, 'pedido inválido (ignorado)', 'pedidos inválidos (ignorados)')}</li>` : ''}
        </ul>`;
      resultado.hidden = false;
      avisar(r.importados ? 'Backup importado' : 'Nada novo para importar', r.importados ? 'sucesso' : 'info');
    } catch (erro) {
      resultado.className = 'resultado erro';
      resultado.textContent = mensagemDeErro(erro);
      resultado.hidden = false;
    }
  });
}

/* ---------------- PDF para o vendedor ---------------- */

async function telaPdf(vez) {
  const todos = await listarPedidos(db);
  const pendentes = filtrarPedidos(todos, { status: STATUS.PENDENTE });
  const miniaturas = await obterMiniaturas(db, pendentes);
  if (vez !== rotaAtual) return;
  const ids = new Set(pendentes.map((p) => p.id));
  for (const id of [...selecaoPdf]) if (!ids.has(id)) selecaoPdf.delete(id); // baixados/excluídos saem

  tela.innerHTML = `
    ${barra('Enviar PDF', '#/', pendentes.length ? '<button type="button" id="todos" class="botao-icone"><span>Todos</span></button>' : '')}
    <p class="dica">Toque nos pedidos pendentes que vão no PDF. Cada pedido sai numa página, com as fotos.</p>
    <ul id="lista" class="lista"></ul>
    <div id="rodape" class="acoes-rodape"></div>`;

  const lista = tela.querySelector('#lista');
  const rodape = tela.querySelector('#rodape');
  const botaoTodos = tela.querySelector('#todos');
  let pronto = null; // { blob, agora, resumo }
  let gerando = false;

  if (!pendentes.length) {
    lista.innerHTML = '<li class="vazio">Nenhuma saída pendente.</li>';
    rodape.remove();
    return;
  }
  lista.innerHTML = pendentes.map((p) => cardSelecao(p, miniaturas.has(p.id) ? urlDe(miniaturas.get(p.id)) : null)).join('');

  const desenharRodape = () => {
    const n = selecaoPdf.size;
    botaoTodos.querySelector('span').textContent = n === pendentes.length ? 'Nenhum' : 'Todos';
    lista.querySelectorAll('[data-id]').forEach((b) => b.setAttribute('aria-pressed', String(selecaoPdf.has(b.dataset.id))));
    if (pronto) {
      const podeEnviar = Boolean(navigator.canShare);
      rodape.innerHTML = `
        <div class="pdf-pronto">
          <p>${esc(pronto.resumo)}</p>
          <div class="pdf-botoes">
            <button type="button" id="salvar" class="botao ${podeEnviar ? '' : 'primario grande'}">${icone('baixar')} Salvar</button>
            ${podeEnviar ? `<button type="button" id="enviar" class="botao primario grande">${icone('compartilhar')} Enviar</button>` : ''}
          </div>
        </div>`;
      return;
    }
    rodape.innerHTML = `<button type="button" id="gerar" class="botao primario grande" ${n && !gerando ? '' : 'disabled'}>
      ${icone('arquivo')} ${gerando ? 'Gerando PDF…' : n ? `Gerar PDF (${n})` : 'Selecione os pedidos'}</button>`;
  };

  const alternar = (id) => {
    if (gerando) return;
    if (selecaoPdf.has(id)) selecaoPdf.delete(id); else selecaoPdf.add(id);
    pronto = null; // mudou a seleção: precisa gerar de novo
    desenharRodape();
  };
  lista.addEventListener('click', (e) => {
    const card = e.target.closest('[data-id]');
    if (card) alternar(card.dataset.id);
  });
  botaoTodos.addEventListener('click', () => {
    if (gerando) return;
    const todosMarcados = selecaoPdf.size === pendentes.length;
    selecaoPdf.clear();
    if (!todosMarcados) pendentes.forEach((p) => selecaoPdf.add(p.id));
    pronto = null;
    desenharRodape();
  });

  rodape.addEventListener('click', async (e) => {
    const acao = e.target.closest('button')?.id;
    if (acao === 'gerar') {
      gerando = true;
      desenharRodape();
      try {
        const escolhidos = pendentes.filter((p) => selecaoPdf.has(p.id)); // na ordem da lista
        const itens = [];
        let nFotos = 0;
        for (const p of escolhidos) {
          const fotos = [];
          for (const f of await listarFotos(db, p)) fotos.push(await fotoParaPdf(f.blob));
          nFotos += fotos.length;
          itens.push({ numero: p.numero, cliente: p.cliente, descricao: p.descricao, criadoEm: p.criadoEm, fotos });
        }
        const agora = new Date();
        const blob = new Blob([montarPdfSaidas(itens, { geradoEm: agora.toISOString() })], { type: 'application/pdf' });
        if (vez !== rotaAtual) return;
        const pl = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
        pronto = { blob, agora, resumo: `PDF pronto: ${pl(itens.length, 'pedido', 'pedidos')}, ${pl(nFotos, 'foto', 'fotos')}, ${formatarTamanho(blob.size)}.` };
      } catch (erro) {
        avisar(mensagemDeErro(erro), 'erro', 6000);
      } finally {
        gerando = false;
        if (vez === rotaAtual) desenharRodape();
      }
    }
    if (acao === 'enviar') {
      try {
        const ok = await compartilharPdf(pronto.blob, pronto.agora);
        if (ok === null) avisar('Este navegador não deixa compartilhar arquivos. Use “Salvar”.', 'info', 5000);
      } catch (erro) {
        avisar(mensagemDeErro(erro), 'erro', 9000);
      }
    }
    if (acao === 'salvar') {
      const a = document.createElement('a');
      a.href = urlDe(pronto.blob);
      a.download = nomeDoPdf(pronto.agora);
      document.body.append(a);
      a.click();
      a.remove();
      avisar('PDF salvo em Downloads');
    }
  });
  desenharRodape();
}

function cardSelecao(p, urlMiniatura) {
  const qtdFotos = p.fotoIds?.length ?? 0;
  const mini = urlMiniatura
    ? `<img class="miniatura" src="${urlMiniatura}" alt="" loading="lazy">`
    : `<div class="miniatura sem-foto">${icone('caixa', { tamanho: 28 })}</div>`;
  return `
    <li>
      <button type="button" class="card pendente selecionavel" data-id="${esc(p.id)}" aria-pressed="false">
        ${mini}
        <div class="card-info">
          <strong class="cliente">${numeroHtml(p)}${esc(p.cliente)}</strong>
          <p class="resumo">${p.descricao ? esc(p.descricao) : '<span class="apagado">Sem descrição</span>'}</p>
          <div class="card-rodape">
            <span class="dado">${icone('relogio', { tamanho: 15 })}${esc(formatarDataHora(p.criadoEm))}</span>
            <span class="dado">${icone('camera', { tamanho: 15 })}${qtdFotos}</span>
          </div>
        </div>
        <span class="marca-selecao" aria-hidden="true">${icone('check', { tamanho: 20 })}</span>
      </button>
    </li>`;
}

/** Compartilha o PDF (o Chrome do Android aceita PDF). true/false (cancelado)/null (sem suporte). */
async function compartilharPdf(blob, agora) {
  if (!navigator.canShare) return null;
  const arquivo = new File([blob], nomeDoPdf(agora), { type: 'application/pdf' });
  if (!navigator.canShare({ files: [arquivo] })) return null;
  try {
    await navigator.share({ files: [arquivo], title: 'Saídas pendentes' });
    return true;
  } catch (e) {
    if (e.name === 'AbortError') return false;
    if (e.name === 'NotAllowedError') {
      const erro = new Error('O celular não deixou compartilhar o PDF. Use “Salvar” e depois envie o arquivo pelo WhatsApp (anexar → Documento).');
      erro.name = 'ErroValidacao';
      throw erro;
    }
    throw e;
  }
}

/**
 * Abre o menu de compartilhar do Android.
 * O Chrome do Android recusa .json com "Permission denied" (mesmo quando canShare diz que pode),
 * então o compartilhamento usa SEMPRE .txt / text/plain — mesmo conteúdo; a importação aceita.
 * Devolve true (compartilhado), false (cancelado) ou null (sem suporte).
 */
async function compartilharArquivo(blob, agora) {
  if (!navigator.canShare) return null;
  const arquivo = new File([blob], nomeDoArquivo(agora, 'txt'), { type: 'text/plain' });
  if (!navigator.canShare({ files: [arquivo] })) return null;
  try {
    await navigator.share({ files: [arquivo], title: 'Backup — Controle de Saídas' });
    return true;
  } catch (e) {
    if (e.name === 'AbortError') return false;
    if (e.name === 'NotAllowedError') {
      const erro = new Error('O celular não deixou compartilhar o arquivo. Use “Salvar arquivo no celular” e depois envie o arquivo pelo WhatsApp (anexar → Documento).');
      erro.name = 'ErroValidacao';
      throw erro;
    }
    throw e;
  }
}

function formatarTamanho(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

async function infoArmazenamento() {
  try {
    const [est, protegido] = await Promise.all([navigator.storage.estimate(), navigator.storage.persisted()]);
    return `Espaço usado pelo app: ${formatarTamanho(est.usage || 0)}. `
      + (protegido ? 'Armazenamento protegido.' : 'Armazenamento ainda não protegido (instale o app na tela inicial).');
  } catch {
    return '';
  }
}

function telaNaoEncontrado() {
  tela.innerHTML = `
    ${barra('Pedido', '#/')}
    <div class="vazio grande-margem">Pedido não encontrado. Ele pode ter sido excluído.</div>`;
}

/* ---------------- Visualizador de fotos (tela cheia) ---------------- */

const visualizador = document.getElementById('visualizador');

function abrirVisualizador(urls, inicio) {
  let atual = inicio;
  visualizador.innerHTML = `
    <div class="vis-area"><img alt="" draggable="false"></div>
    <div class="vis-topo">
      <span class="vis-contador"></span>
      <button type="button" class="vis-botao" data-acao="fechar" aria-label="Fechar">${icone('fechar', { tamanho: 26 })}</button>
    </div>
    ${urls.length > 1 ? `
      <button type="button" class="vis-botao vis-anterior" data-acao="anterior" aria-label="Foto anterior">${icone('voltar', { tamanho: 28 })}</button>
      <button type="button" class="vis-botao vis-proxima" data-acao="proxima" aria-label="Próxima foto">${icone('avancar', { tamanho: 28 })}</button>` : ''}
    <p class="vis-dica">Use dois dedos para ampliar · toque duplo também</p>
    <button type="button" class="vis-ajustar" data-acao="ajustar" hidden>Ajustar</button>`;
  const area = visualizador.querySelector('.vis-area');
  const img = area.querySelector('img');
  const contador = visualizador.querySelector('.vis-contador');
  const botaoAjustar = visualizador.querySelector('.vis-ajustar');

  // ---- Zoom: pinça, arraste, toque duplo, roda do mouse (PC) ----
  let z = { ...ESTADO_INICIAL };
  const aplicar = (novo, animar = false) => {
    z = limitarPosicao(novo, { largura: img.clientWidth, altura: img.clientHeight },
      { largura: area.clientWidth, altura: area.clientHeight });
    img.style.transition = animar ? 'transform .2s ease-out' : 'none';
    img.style.transform = `translate(${z.x}px, ${z.y}px) scale(${z.s})`;
    const ampliada = z.s > 1.01;
    area.classList.toggle('ampliada', ampliada);
    botaoAjustar.hidden = !ampliada;
  };
  // Ponto da tela relativo ao centro da área (onde fica o centro da foto sem zoom).
  const ponto = (cx, cy) => {
    const r = area.getBoundingClientRect();
    return { x: cx - (r.left + r.width / 2), y: cy - (r.top + r.height / 2) };
  };

  const mostrar = (i) => {
    atual = (i + urls.length) % urls.length;
    img.src = urls[atual];
    aplicar({ ...ESTADO_INICIAL });
    contador.textContent = `${atual + 1} / ${urls.length}`;
  };

  const dedos = new Map(); // pointerId -> {x, y}
  let gesto = null; // { tipo: 'um'|'pinca', ... }
  let ultimoToque = null; // { t, x, y } para detectar toque duplo

  const iniciarGesto = () => {
    const pts = [...dedos.values()];
    if (pts.length >= 2) {
      const [a, b] = pts;
      gesto = {
        tipo: 'pinca', inicio: z, multi: true,
        dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        medio: ponto((a.x + b.x) / 2, (a.y + b.y) / 2),
      };
    } else if (pts.length === 1) {
      // Se veio de uma pinça (sobrou um dedo), continua só arrastando, sem contar como toque/deslize.
      gesto = {
        tipo: 'um', inicio: z, multi: gesto?.multi || false,
        x0: pts[0].x, y0: pts[0].y, t0: Date.now(), moveu: false,
      };
    } else {
      gesto = null;
    }
  };

  area.addEventListener('pointerdown', (e) => {
    try { area.setPointerCapture(e.pointerId); } catch { /* ponteiro já encerrado */ }
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    iniciarGesto();
  });

  area.addEventListener('pointermove', (e) => {
    if (!dedos.has(e.pointerId) || !gesto) return;
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gesto.tipo === 'pinca') {
      const [a, b] = [...dedos.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      aplicar(aplicarPinca(gesto.inicio, gesto.dist, dist, gesto.medio, ponto((a.x + b.x) / 2, (a.y + b.y) / 2)));
    } else {
      const dx = e.clientX - gesto.x0;
      const dy = e.clientY - gesto.y0;
      if (Math.hypot(dx, dy) > 10) gesto.moveu = true;
      if (gesto.inicio.s > 1.01) aplicar({ s: gesto.inicio.s, x: gesto.inicio.x + dx, y: gesto.inicio.y + dy });
    }
  });

  const soltar = (e) => {
    if (!dedos.has(e.pointerId)) return;
    const g = gesto;
    dedos.delete(e.pointerId);
    if (dedos.size > 0) { iniciarGesto(); return; }
    gesto = null;
    if (!g) return;
    if (g.multi) { aplicar(arredondarFim(z), true); ultimoToque = null; return; }
    if (e.type === 'pointercancel') return;
    const dx = e.clientX - g.x0;
    if (!g.moveu && Date.now() - g.t0 < 350) {
      // Toque: o segundo toque perto e rápido = toque duplo. Toque simples não faz nada.
      const agora = Date.now();
      if (ultimoToque && agora - ultimoToque.t < 320
        && Math.hypot(e.clientX - ultimoToque.x, e.clientY - ultimoToque.y) < 40) {
        const p = ponto(e.clientX, e.clientY);
        aplicar(alternarToqueDuplo(z, p.x, p.y), true);
        ultimoToque = null;
      } else {
        ultimoToque = { t: agora, x: e.clientX, y: e.clientY };
      }
      return;
    }
    // Deslizar para os lados troca de foto só quando não há zoom.
    if (g.inicio.s <= 1.01 && urls.length > 1 && Math.abs(dx) > 60) mostrar(atual + (dx < 0 ? 1 : -1));
  };
  area.addEventListener('pointerup', soltar);
  area.addEventListener('pointercancel', soltar);

  // PC: roda do mouse amplia/reduz no ponto do cursor.
  area.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = ponto(e.clientX, e.clientY);
    aplicar(arredondarFim(zoomNoPonto(z, z.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15), p.x, p.y)));
  }, { passive: false });

  visualizador.onclick = (e) => {
    const acao = e.target.closest('[data-acao]')?.dataset.acao;
    if (acao === 'fechar') visualizador.close();
    if (acao === 'anterior') mostrar(atual - 1);
    if (acao === 'proxima') mostrar(atual + 1);
    if (acao === 'ajustar') aplicar({ ...ESTADO_INICIAL }, true);
  };
  mostrar(inicio);
  visualizador.showModal();
}

function fecharVisualizador() {
  if (visualizador.open) visualizador.close();
}

iniciar();
