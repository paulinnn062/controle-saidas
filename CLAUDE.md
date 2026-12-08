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
- **Versão:** a cada publicação, aumentar `js/version.js`, `package.json` e `VERSAO` em
  `service-worker.js`, e registrar no `CHANGELOG.md`. O teste `versao.test.js` confere
  que as quatro estão iguais e que todo arquivo de `js/`, `css/` e `icons/` está em
  `ARQUIVOS` do service worker (arquivo novo = incluir lá).
- Rodar `npm test` antes de dizer que algo está pronto. Um commit por etapa que funcionar.

## Decisões
- **Modelo de dados (DB `controle-saidas`, versão 2):**
  - store `pedidos` (keyPath `id`, índices `status`, `criadoEm`, `numero` único): `{ id, numero,
    cliente, descricao, status: 'pendente'|'baixado', criadoEm, baixadoEm|null, atualizadoEm,
    fotoIds: [] }` — datas em ISO (UTC).
  - store `meta` (keyPath `chave`, desde v2): `{ chave: 'ultimoNumero', valor }`.
  - **Número curto (desde 1.6.0):** `numero` inteiro, mostrado como `#014` (`formatarNumero`).
    Dado na criação, na mesma transação (`proximoNumero`); nunca reaproveitado (excluir não
    libera). A migração 2 numerou os pedidos antigos pela data de saída (mais antigo = 1).
    Busca aceita `14`, `#14`, `014`, `#014`.
  - store `fotos` (keyPath `id`, índice `pedidoId`): `{ id, pedidoId, blob, miniatura,
    largura, altura, criadoEm }`. A ordem das fotos é a de `pedido.fotoIds`.
- **Fotos:** comprimidas no aparelho (`js/fotos.js`, canvas) para largura máx. 1920px,
  JPEG 0.85 (desde 1.4.0; antes 1280px/0.75, achado com pouca definição. Limita a *largura*;
  foto em pé fica 1920×2560). Miniatura
  240px JPEG 0.7 só para a lista. Guardadas como Blob (não base64) no IndexedDB.
- Pedido + fotos são gravados na **mesma transação** (ou tudo, ou nada).
- Fotos do rascunho (ainda não salvas) podem ser tiradas sem confirmação; fotos já salvas
  só com confirmação. Anexar fotos a um pedido salvo também pede confirmação.
- **Baixa:** `darBaixa` recusa pedido já baixado (preserva a data original);
  `desfazerBaixa` volta para pendente e limpa `baixadoEm`. Após dar baixa, volta para a lista.
- **IDs:** UUID v4 (`novoId()`), com alternativa via `crypto.getRandomValues` porque
  `crypto.randomUUID` não existe em HTTP (teste pelo IP do PC no Wi-Fi).
- **Busca:** dentro da aba atual, sem diferenciar maiúsculas/acentos, todas as palavras
  precisam aparecer em cliente ou descrição.
- **Ordem:** pendentes por data de saída (recente primeiro); baixados por data da baixa.
- **Navegação por hash** (`#/`, `#/novo`, `#/pedido/<id>`, `#/pedido/<id>/editar`) para o
  botão voltar do Android funcionar.
- **Rascunho** de nova saída fica em memória enquanto o app está aberto (sai ao salvar ou limpar).
- **Visualizador de fotos:** zoom próprio (pinça 1x–5x, arraste, toque duplo 2,5x, botão "Ajustar";
  `touch-action: none` para o Chrome não ampliar a página). Toque simples não faz nada.
  Deslizar troca de foto só sem zoom.
- **Câmera (desde 1.3.0):** a câmera do Android demora na tela de confirmar (OK), então o botão
  "Câmera" abre câmera própria (`getUserMedia`, pede até 3840×2160) em modo sequência: tira
  a foto com `ImageCapture.takePhoto()` na maior resolução (desde 1.4.0 — o quadro do vídeo saía
  com pouca definição; continua como alternativa sem ImageCapture), sem flash automático, e
  comprime com `comprimirFonte`. Se a foto vier deitada em relação ao visor, gira 90° horário.
  Lente (desde 1.4.1): o Chrome às vezes abria a grande-angular; agora abre a traseira principal
  (`js/lentes.js`: menor número em "camera2 N, facing back") e há botão "1/N" para trocar
  (escolha só em memória). Alternativa "Câmera do celular" (input
  com `capture`) para pouca luz. Sem `getUserMedia`/HTTPS, o botão volta a ser o input nativo.
  Fechar com fotos = confirmação para descartar; voltar do Android = mesmo que fechar.
- **Confirmações** usam `<dialog>` próprio (botões grandes), não `window.confirm`.
- **Backup (`js/backup.js`, tela `#/backup`):** arquivo JSON
  `{ app: 'controle-saidas-backup', formato: 1, versaoApp, exportadoEm, pedidos: [...] }`,
  só pedidos **pendentes** (com `numero`, campo opcional desde 1.6.0 — por isso `formato`
  continua 1: versões antigas só ignoram o campo), cada um com `fotos: [{ tipo, largura, altura, criadoEm, dados(base64), miniatura(base64) }]`.
  Se o formato mudar, aumentar `FORMATO` e manter a leitura dos formatos antigos.
- **Importar:** a identidade é o `id` do pedido. ID existente => ignorado (nunca duplica nem
  sobrescreve). Cada pedido é gravado inteiro numa transação. Fotos importadas recebem IDs novos.
  Pedido inválido (sem cliente/data/status, base64 quebrado) é pulado e contado no resumo.
  Número: mantém o do backup se estiver livre no aparelho; se já for usado (ou não vier),
  recebe o próximo livre.
- **Compartilhar:** fluxo em dois toques ("Gerar backup" → "Compartilhar"), porque o
  `navigator.share` exige toque recente. O Chrome Android recusa `.json` com
  "NotAllowedError: Permission denied" **mesmo com `canShare` retornando true** (visto em
  aparelho real, v1.0.0) — por isso compartilhar usa SEMPRE `.txt`/`text/plain` (mesmo
  conteúdo). "Salvar arquivo" baixa `.json`. A importação aceita os dois. Sem Web Share
  (PC), só aparece "Salvar arquivo".
- **PDF para o vendedor (`js/pdf.js`, tela `#/pdf`, desde 1.5.0):** seleção de pendentes
  (guardada em memória), capa com a lista se houver mais de um pedido, uma página A4 por pedido
  (cliente, data, descrição, fotos em grade de 2 colunas; 1 foto ocupa a largura). PDF montado à
  mão, sem biblioteca: Helvetica/WinAnsi (acentos ok; caractere fora vira "?"), JPEG embutido com
  DCTDecode. Fotos reduzidas por `fotoParaPdf` (1280px, 0.8). Dois toques ("Gerar PDF" →
  "Enviar"/"Salvar"); compartilhar como `application/pdf`. Nome `saidas-DD-MM-AAAA-HHMM.pdf`.
- **Offline (service worker clássico, `service-worker.js`):** pré-cache de todos os arquivos
  no install (com `cache: 'reload'` para não pegar cache HTTP velho do GitHub Pages);
  cache-first; navegação => `index.html` do cache. Caminhos relativos (`./`) porque o site
  fica em `/controle-saidas/`. No activate apaga só caches `controle-saidas-*` antigos.
- **Atualização:** sem `skipWaiting` automático. A página (`js/atualizacao.js`) mostra a faixa
  "Nova versão (vX) disponível — Atualizar"; ao tocar envia `ATUALIZAR` ao SW e recarrega no
  `controllerchange`. Se houver rascunho não salvo, pede confirmação. Procura atualização
  quando o app volta a ficar visível.
- **Instalar:** botão "⬇ Instalar" na lista via `beforeinstallprompt` (some se não disponível).
- **Ícones:** gerados por `node scripts/gerar-icones.mjs` (PNG sem dependências).

## Publicação (GitHub Pages)
- Repositório `paulinnn062/controle-saidas`, Pages a partir de `main` / root, com `.nojekyll`.
- Site: https://paulinnn062.github.io/controle-saidas/
- Publicar = `npm test` passando, versão aumentada, commit e `git push`.
- Testes: Vitest + fake-indexeddb (lógica e banco). Telas verificadas manualmente no navegador.

## Visual (desde 1.1.0)
- Pedido do usuário: **nada com "cara de IA"**. Não usar emojis na interface; ícones só de
  `js/icones.js` (SVG em traço, `currentColor`). Evitar pílulas/bolhas, gradientes e azul padrão.
- Paleta: grafite (`--fundo #121315`), amarelo de sinalização (`--acento #ffc83d`) só para a ação
  principal, laranja = pendente, verde = baixado/confirmar baixa, vermelho = excluir.
- Cards = etiquetas com faixa lateral do status. Rótulos curtos em maiúsculas espaçadas.
- Ação principal de cada tela numa barra fixa embaixo (`.acoes-rodape`), para usar com uma mão.
- Manter os textos pedidos na especificação: abas "Pendentes" / "Baixados (OK)", botão "Dar Baixa (OK)".

## Estrutura
- `index.html`, `css/style.css`
- `js/app.js` (telas/rotas), `js/ui.js` (diálogo, aviso, escape), `js/db.js` (IndexedDB),
  `js/pedidos.js` (regras puras: validação, busca, ordem, datas), `js/fotos.js` (compressão),
  `js/backup.js` (exportar/importar), `js/zoom.js` (cálculo do zoom das fotos), `js/camera.js` (câmera do app), `js/lentes.js` (escolha da lente), `js/pdf.js` (PDF para o vendedor), `js/atualizacao.js` (service worker, aviso, instalar),
  `js/version.js`, `service-worker.js`, `manifest.json`, `icons/`
- Dica de desenvolvimento: com o service worker ativo, o navegador usa os arquivos do cache.
  Para ver mudanças locais sem subir versão, desregistrar o SW (DevTools → Application).
- `tests/` (Vitest), `scripts/serve.mjs` (servidor local: `npm run serve`)

## Comandos
- `npm test` — roda os testes
- `npm run serve` — serve em http://localhost:8080 e mostra o endereço para o celular
