// Utilitários de interface: escape de HTML, avisos (toast), confirmação e mensagens de erro.

const MAPA_ESCAPE = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function esc(texto) {
  return (texto ?? '').toString().replace(/[&<>"']/g, (c) => MAPA_ESCAPE[c]);
}

let temporizadorAviso;

/** Mostra uma mensagem curta no rodapé. tipo: 'sucesso' | 'erro' | 'info' */
export function avisar(mensagem, tipo = 'sucesso', duracao = 2800) {
  const el = document.getElementById('aviso');
  el.textContent = mensagem;
  el.className = `aviso ${tipo}`;
  el.hidden = false;
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => { el.hidden = true; }, duracao);
}

/** Caixa de confirmação com botões grandes. Resolve true se o usuário confirmar. */
export function confirmar(mensagem, { titulo = '', ok = 'Confirmar', cancelar = 'Cancelar', perigo = false, sucesso = false } = {}) {
  const estilo = perigo ? 'perigo' : sucesso ? 'sucesso' : 'primario';
  const dlg = document.getElementById('dialogo');
  dlg.innerHTML = `
    <form method="dialog" class="dialogo-conteudo">
      ${titulo ? `<h2>${esc(titulo)}</h2>` : ''}
      <p>${esc(mensagem)}</p>
      <div class="dialogo-botoes">
        <button value="cancelar" class="botao" autofocus>${esc(cancelar)}</button>
        <button value="ok" class="botao ${estilo}">${esc(ok)}</button>
      </div>
    </form>`;
  return new Promise((resolve) => {
    dlg.returnValue = '';
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'), { once: true });
    dlg.showModal();
  });
}

/** Converte erros técnicos em mensagens que dá para entender. */
export function mensagemDeErro(erro) {
  if (!erro) return 'Erro desconhecido.';
  switch (erro.name) {
    case 'QuotaExceededError':
      return 'Sem espaço no celular para salvar. Libere espaço (fotos, apps) e tente de novo.';
    case 'ErroValidacao':
    case 'NaoEncontrado':
      return erro.message;
    case 'InvalidStateError':
    case 'TransactionInactiveError':
      return 'O banco de dados foi fechado. Feche e abra o app de novo.';
    default:
      return `Não foi possível concluir: ${erro.message || erro.name || String(erro)}`;
  }
}
