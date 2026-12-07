// Telas e navegação do app.
import { APP_VERSION } from './version.js';
import {
  abrirDB, criarPedido, listarPedidos, obterPedido, atualizarPedido, excluirPedido,
} from './db.js';
import { STATUS, filtrarPedidos, contarPorStatus, formatarDataHora } from './pedidos.js';
import { esc, avisar, confirmar, mensagemDeErro } from './ui.js';

const tela = document.getElementById('tela');
let db = null;

// Estado da lista (mantido ao ir e voltar dos detalhes).
const estado = { aba: STATUS.PENDENTE, busca: '' };

// Rascunho da nova saída: fica em memória até salvar ou limpar.
let rascunho = { cliente: '', descricao: '' };

// Evita que uma tela antiga sobrescreva a atual quando a navegação é rápida.
let rotaAtual = 0;

async function iniciar() {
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
  window.scrollTo(0, 0);
  try {
    if (partes[0] === 'novo') return await telaFormulario(vez, null);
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
      ${voltarPara ? `<a class="voltar" href="${voltarPara}" aria-label="Voltar">‹</a>` : ''}
      <h1>${esc(titulo)}</h1>
      ${extra}
    </header>`;
}

function seloStatus(status) {
  return status === STATUS.BAIXADO
    ? '<span class="selo ok">Baixado ✓</span>'
    : '<span class="selo pendente">Pendente</span>';
}

/* ---------------- Lista ---------------- */

async function telaLista(vez) {
  const todos = await listarPedidos(db);
  if (vez !== rotaAtual) return;
  const cont = contarPorStatus(todos);

  tela.innerHTML = `
    ${barra('Controle de Saídas', null, `<span class="versao">v${esc(APP_VERSION)}</span>`)}
    <nav class="abas" role="tablist">
      <button role="tab" data-aba="${STATUS.PENDENTE}">Pendentes <span class="contador">${cont.pendente}</span></button>
      <button role="tab" data-aba="${STATUS.BAIXADO}">Baixados (OK) <span class="contador">${cont.baixado}</span></button>
    </nav>
    <div class="busca">
      <input id="busca" type="search" placeholder="Buscar cliente ou descrição"
             autocomplete="off" enterkeyhint="search" aria-label="Buscar" value="${esc(estado.busca)}">
    </div>
    <ul id="lista" class="lista"></ul>
    <a href="#/novo" class="fab" aria-label="Nova saída"><span aria-hidden="true">＋</span> Nova saída</a>`;

  const lista = tela.querySelector('#lista');
  const abas = tela.querySelectorAll('[data-aba]');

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
    lista.innerHTML = itens.map(cardPedido).join('');
  };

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

function cardPedido(p) {
  const qtdFotos = p.fotoIds?.length ?? 0;
  const data = p.status === STATUS.BAIXADO ? p.baixadoEm : p.criadoEm;
  return `
    <li>
      <a class="card" href="#/pedido/${encodeURIComponent(p.id)}">
        <div class="miniatura sem-foto" aria-hidden="true">📦</div>
        <div class="card-info">
          <div class="card-topo">
            <strong class="cliente">${esc(p.cliente)}</strong>
            ${seloStatus(p.status)}
          </div>
          <p class="resumo">${p.descricao ? esc(p.descricao) : '<span class="apagado">Sem descrição</span>'}</p>
          <div class="card-rodape">
            <span>${esc(formatarDataHora(data))}</span>
            <span>📷 ${qtdFotos}</span>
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
      <label for="cliente">Cliente <span class="obrigatorio">*</span></label>
      <input id="cliente" name="cliente" type="text" autocomplete="off" autocapitalize="words"
             enterkeyhint="next" value="${esc(valores.cliente)}">
      <label for="descricao">Descrição</label>
      <textarea id="descricao" name="descricao" rows="6" autocapitalize="sentences"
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
    form.addEventListener('input', () => { rascunho = lerCampos(); });
    form.querySelector('#limpar').addEventListener('click', async () => {
      const { cliente, descricao } = lerCampos();
      if ((cliente.trim() || descricao.trim()) && !(await confirmar('Apagar o que foi digitado?', { ok: 'Limpar', perigo: true }))) return;
      rascunho = { cliente: '', descricao: '' };
      campoCliente.value = '';
      campoDescricao.value = '';
      mostrarErro('');
      campoCliente.focus();
    });
  }
  campoCliente.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); campoDescricao.focus(); }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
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
        await criarPedido(db, dados);
        rascunho = { cliente: '', descricao: '' };
        estado.aba = STATUS.PENDENTE;
        avisar('Saída salva como pendente');
        location.replace('#/');
      }
    } catch (erro) {
      // Nada é apagado: os campos continuam preenchidos para tentar de novo.
      mostrarErro(mensagemDeErro(erro));
      botaoSalvar.disabled = false;
    }
  });

  if (!valores.cliente) campoCliente.focus();
}

/* ---------------- Detalhes ---------------- */

async function telaDetalhes(vez, id) {
  const p = await obterPedido(db, id);
  if (vez !== rotaAtual) return;
  if (!p) return telaNaoEncontrado();

  tela.innerHTML = `
    ${barra('Pedido', '#/')}
    <section class="detalhes">
      ${seloStatus(p.status)}
      <h2 class="cliente-grande">${esc(p.cliente)}</h2>
      <p class="descricao-completa">${p.descricao ? esc(p.descricao) : '<span class="apagado">Sem descrição</span>'}</p>
      <dl class="datas">
        <div><dt>Saída</dt><dd>${esc(formatarDataHora(p.criadoEm))}</dd></div>
        <div><dt>Baixa</dt><dd>${esc(formatarDataHora(p.baixadoEm))}</dd></div>
      </dl>
      <div class="acoes">
        <a class="botao" href="#/pedido/${encodeURIComponent(p.id)}/editar">✏️ Editar cliente / descrição</a>
        <button type="button" id="excluir" class="botao perigo-contorno">🗑️ Excluir pedido</button>
      </div>
    </section>`;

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

function telaNaoEncontrado() {
  tela.innerHTML = `
    ${barra('Pedido', '#/')}
    <div class="vazio grande-margem">Pedido não encontrado. Ele pode ter sido excluído.</div>`;
}

iniciar();
