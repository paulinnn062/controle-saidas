# Controle de Saídas — regras e decisões do projeto

PWA pessoal, mobile-first, 100% offline, para registrar saídas manuais de mercadoria
(fotos + cliente + descrição) e controlar o que falta dar baixa no sistema.
Uso principal: Chrome no Android, instalado na tela inicial.

## Regras fixas
- **HTML, CSS e JavaScript puro** (ES modules). Sem frameworks, sem build, sem backend.
  Dependências npm só como `devDependencies` (testes/servidor local).
- **Dados e fotos só no IndexedDB.** Nunca usar localStorage/sessionStorage para dados.
- **Migrações nunca apagam dados.** Toda mudança de esquema = nova versão em `DB_VERSION`
  + nova função em `MIGRACOES` (js/db.js) que transforma/preserva o que existe.
  Nunca editar uma migração já publicada; nunca `deleteObjectStore` com dados.
- **Erro ao salvar não perde o que foi digitado:** o formulário só é limpo após sucesso.
- **Toda alteração/remoção pede confirmação** (editar, remover foto, excluir, desfazer baixa).
- **Sem dados reais de clientes** no código, testes ou exemplos (usar nomes fictícios).
- **Versão:** a cada publicação, aumentar `js/version.js`, `package.json` e o nome do cache
  do service worker, e registrar no `CHANGELOG.md`. O teste `versao.test.js` confere
  que versão do app, package.json e CHANGELOG estão iguais.
- Rodar `npm test` antes de dizer que algo está pronto. Um commit por etapa que funcionar.

## Decisões
- **Modelo de dados (DB `controle-saidas`, versão 1):**
  - store `pedidos` (keyPath `id`): `{ id, cliente, descricao, status: 'pendente'|'baixado',
    criadoEm, baixadoEm|null, atualizadoEm, fotoIds: [] }` — datas em ISO (UTC).
  - store `fotos` (keyPath `id`, índice `pedidoId`): usado a partir da etapa 2.
- **IDs:** UUID v4 (`novoId()`), com alternativa via `crypto.getRandomValues` porque
  `crypto.randomUUID` não existe em HTTP (teste pelo IP do PC no Wi-Fi).
- **Busca:** dentro da aba atual, sem diferenciar maiúsculas/acentos, todas as palavras
  precisam aparecer em cliente ou descrição.
- **Ordem:** pendentes por data de saída (recente primeiro); baixados por data da baixa.
- **Navegação por hash** (`#/`, `#/novo`, `#/pedido/<id>`, `#/pedido/<id>/editar`) para o
  botão voltar do Android funcionar.
- **Rascunho** de nova saída fica em memória enquanto o app está aberto (sai ao salvar ou limpar).
- **Confirmações** usam `<dialog>` próprio (botões grandes), não `window.confirm`.
- **Backup (etapa 4):** um `.json` só com pendentes e fotos em base64; importação ignora IDs
  que já existem (não sobrescreve) e mostra resumo. Botão Compartilhar (Web Share) + download.
- **Atualização (etapa 3):** faixa "Nova versão disponível"; só recarrega quando o usuário toca.
- Testes: Vitest + fake-indexeddb (lógica e banco). Telas verificadas manualmente no navegador.

## Estrutura
- `index.html`, `css/style.css`
- `js/app.js` (telas/rotas), `js/ui.js` (diálogo, aviso, escape), `js/db.js` (IndexedDB),
  `js/pedidos.js` (regras puras: validação, busca, ordem, datas), `js/version.js`
- `tests/` (Vitest), `scripts/serve.mjs` (servidor local: `npm run serve`)

## Comandos
- `npm test` — roda os testes
- `npm run serve` — serve em http://localhost:8080 e mostra o endereço para o celular
