# Changelog

Formato: versão — data — mudanças. Versões seguem `MAIOR.MENOR.CORREÇÃO`.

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
