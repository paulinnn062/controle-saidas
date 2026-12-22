# Changelog

Formato: versão — data — mudanças. Versões seguem `MAIOR.MENOR.CORREÇÃO`.

## [1.6.1] — 2026-12-22
### Correções
- Nova saída: "Salvar" só libera quando todas as fotos terminam de ser preparadas. Antes, com dois
  lotes de fotos (ou saindo e voltando da tela), dava para salvar sem parte delas, e as que
  faltavam iam para a saída seguinte.
- Câmera do app: apertar voltar várias vezes podia fechar a tela deixando a câmera ligada e
  perdendo as fotos. Agora a câmera desliga e as fotos são mantidas.
- Anexar fotos: se der erro ao gravar (ex.: sem espaço), dá para tentar de novo sem perder as fotos.
- Abrir um pedido que não existe mais mostra "Pedido não encontrado", e não um erro técnico.
- Backup: sair da tela enquanto o arquivo é gerado não mostra mais erro; arquivo com um item vazio
  importa os demais pedidos.
- Nenhuma mudança no formato dos dados.

## [1.6.0] — 2026-12-08
### Número curto do pedido
- Cada pedido tem um número curto (#001, #002...), mostrado na lista, nos detalhes e no PDF
  (capa e título de cada página). Assim o vendedor pode responder "dei baixa no 14".
- Os pedidos que já existiam foram numerados pela data de saída (o mais antigo é o #001).
  Nenhum dado foi apagado (banco na versão 2, migração só acrescenta o número).
- O número não é reaproveitado: se um pedido for excluído, o próximo continua a contagem.
- A busca encontra pelo número: "14", "#14" ou "#014".
- O backup leva o número. Ao importar, o número é mantido se estiver livre no aparelho;
  se já estiver em uso, o pedido importado recebe o próximo número livre.

## [1.5.0] — 2026-12-08
### PDF dos pendentes para o vendedor
- Botão "PDF" na tela inicial: escolha os pedidos pendentes (um a um ou "Todos") e toque em
  "Gerar PDF". Depois "Enviar" (WhatsApp etc.) ou "Salvar".
- O PDF tem uma capa com a lista dos pedidos (quando vai mais de um) e uma página por pedido:
  cliente, data de saída, descrição e as fotos grandes. Muitas fotos continuam na página seguinte.
- As fotos vão reduzidas (1280px, JPEG 0.8) para o arquivo ficar leve. O nome do arquivo não
  leva nome de cliente. Gerado no próprio celular, funciona offline. Nenhuma mudança nos dados.

## [1.4.1] — 2026-12-08
### Câmera do app usa a lente principal
- O Chrome às vezes abria a lente grande-angular (imagem "sem zoom", sem foco de perto e menos
  nítida). Agora a câmera do app escolhe a câmera traseira principal.
- Botão de lente no topo (ex.: "1/3") para trocar entre as câmeras traseiras; a escolha vale
  enquanto o app estiver aberto. Nenhuma mudança nos dados.

## [1.4.0] — 2026-12-08
### Fotos mais nítidas
- A câmera do app agora tira foto de verdade (`ImageCapture.takePhoto`, resolução cheia do sensor),
  em vez de copiar um quadro do vídeo do visor. Continua sem a tela de confirmação (OK).
  Se o celular não suportar, volta ao jeito antigo.
- Compressão mais leve para todas as fotos novas: largura máxima 1920px (antes 1280px) e JPEG 0.85
  (antes 0.75). Cada foto ocupa mais espaço (cerca de 2 a 3 vezes). Fotos já salvas não mudam.
- Nenhuma mudança no formato dos dados.

## [1.3.0] — 2026-12-07
### Câmera dentro do app (modo sequência)
- "Câmera" abre um visor dentro do app: cada toque no disparador tira a foto na hora, sem a tela
  de confirmação (OK) da câmera do Android, e dá para tirar várias seguidas. Miniaturas e contador
  embaixo; "Concluir" leva todas para o pedido.
- Lanterna (quando o celular permite). Fechar com fotos tiradas pede confirmação para descartar.
- "Câmera do celular" continua disponível (abre a câmera do Android, como antes), para lugares
  escuros ou quando precisar da qualidade máxima. "Galeria" não mudou.
- As fotos não vão para a galeria do celular. Nenhuma mudança nos dados.

## [1.2.0] — 2026-12-07
### Zoom das fotos
- Foto em tela cheia com zoom livre: pinça com dois dedos (de 1x até 5x), no ponto entre os dedos;
  dá para aumentar ou diminuir só um pouco.
- Com zoom, um dedo arrasta a foto; a foto não sai da tela.
- Toque simples não amplia mais. Toque duplo amplia 2,5x no ponto tocado (outro toque duplo volta).
- Botão "Ajustar" aparece com zoom e volta a foto ao tamanho normal.
- Deslizar para os lados só troca de foto quando não há zoom. No PC, a roda do mouse amplia.
- O zoom agora é só da foto (antes a pinça ampliava a página inteira). Nenhuma mudança nos dados.

## [1.1.0] — 2026-12-07
### Visual novo
- Sem emojis: ícones próprios em traço (`js/icones.js`).
- Paleta "expedição": grafite neutro + amarelo de sinalização nas ações principais;
  laranja = pendente, verde = baixado. Ícone do app na mesma paleta.
- Cards em formato de etiqueta, com faixa lateral da cor do status; selo de status em texto.
- Abas sublinhadas; busca com ícone; abas e busca ficam fixas ao rolar.
- "Nova saída" virou barra fixa embaixo (em vez do botão flutuante arredondado).
- Detalhes: "Dar Baixa (OK)" / "Desfazer baixa" sempre na barra de baixo; editar e excluir
  em lista de ações.
- Avisos e faixa de atualização mais discretos. Nenhuma mudança nos dados.

## [1.0.1] — 2026-12-07
### Correção
- "Compartilhar" o backup dava "Permission denied" no Chrome do Android: o Chrome recusa
  arquivos `.json` mesmo dizendo que aceitava. Agora o backup é compartilhado sempre como `.txt`
  (mesmo conteúdo; a importação aceita). Se o celular ainda recusar, a mensagem explica como
  usar "Salvar arquivo" e enviar pelo WhatsApp.

## [1.0.0] — 2026-12-07
### Etapa 4 — backup
- Nova tela "Backup" (botão no topo da lista).
- Exportar: gera um único arquivo `.json` só com os pedidos **pendentes** e as fotos (base64).
  Depois de gerar: "Compartilhar" (menu do Android: WhatsApp, Drive…) ou "Salvar arquivo".
  Como o Chrome do Android não compartilha `.json`, o compartilhamento usa `.txt` com o mesmo conteúdo.
- Importar: lê `.json` ou `.txt`, mostra resumo antes de confirmar; pedidos cujo ID já existe
  são ignorados (não duplica nem sobrescreve); pedidos inválidos são pulados e contados.
- Mostra o espaço usado e se o armazenamento está protegido.

## [0.3.0] — 2026-12-07
### Etapa 3 — modo offline e instalação
- `manifest.json` e ícones próprios: instala na tela inicial do Android e abre como app.
- `service-worker.js`: guarda todos os arquivos do app; abre e funciona sem internet.
- Aviso "Nova versão disponível — Atualizar" quando há publicação nova. Só recarrega quando
  o usuário toca; se houver saída começada e não salva, pergunta antes.
- Procura atualização sempre que o app volta para a tela.
- Botão "Instalar" no topo da lista quando o Chrome permite instalar.
- Atualizar apaga só o cache de arquivos antigo; os pedidos e fotos (IndexedDB) não são tocados.

## [0.2.0] — 2026-12-07
### Etapa 2 — fotos e baixa
- Fotos pela câmera ou galeria (várias de uma vez) na nova saída; comprimidas para até
  1280px de largura em JPEG 0.75, com miniatura de 240px para a lista.
- Pedido e fotos são gravados juntos: se der erro, nada fica pela metade e o formulário continua preenchido.
- Miniatura da primeira foto no card da lista.
- Detalhes: fotos em tamanho maior; toque abre em tela cheia, toque de novo amplia;
  deslizar ou setas trocam de foto.
- Anexar mais fotos depois e remover foto (ambos com confirmação).
- Botão grande "Dar Baixa (OK)" com confirmação e aviso de sucesso; "Desfazer baixa" com confirmação.
- Banco continua na versão 1 (o store de fotos já existia) — sem migração.

## [0.1.0] — 2026-12-07
### Etapa 1 — cadastro e lista
- Lista de pedidos com abas "Pendentes" (padrão) e "Baixados (OK)", com contadores.
- Busca por cliente ou descrição (ignora maiúsculas e acentos).
- Cards com cliente, resumo da descrição, data/hora, quantidade de fotos e status.
- Nova saída (botão flutuante): cliente obrigatório e descrição; salva como pendente.
- Rascunho mantido enquanto o app está aberto; erro ao salvar não apaga o que foi digitado.
- Detalhes do pedido, edição de cliente/descrição (com confirmação) e exclusão (com confirmação).
- Banco IndexedDB versão 1 com estrutura de migrações; pedido de armazenamento persistente.
- Versão exibida no app.
