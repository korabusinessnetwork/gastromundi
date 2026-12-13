
- 2026-12-13T00:03:32.133Z hook: liberou a parada após 3 bloqueios sem progresso
- 4.0 triagem por três frentes paralelas, resumo em TRIAGEM.md.
- 4.1 dados do front: D-10, D-12, D-14, D-16, D-17 (clientes e lançamentos), D-18, D-19, D-20, D-21, R-14, R-16, mais o teste do useApp com prazo maior; vitest 5900/5900, lint e build limpos.
- 4.2 servidor: lerCorpoJson, manage-user, jarvas-assistente (chave antes da cota, nome do estabelecimento, estoque no mínimo, modelo Haiku), ler-cardapio-ia, assinatura-recarga (decidirAcesso, devolução já feita), detalhe técnico fora das NFC-e, travessões das mensagens; src/lib 1196/1196. PR 243 (4.1) mesclado, com o conserto dos temporizadores do Palm.
- 4.3 migration 20270118 com guarda; guarda antigo do rate limit atualizado; src/lib 1135/1135. PR 244 (4.2) mesclado.
- 4.4 NFC-e: fila não trava, inutilização com teto, reenvio só com XML, endereços da SEFAZ pela tabela, vDesc/vOutro rateados, conferência com a venda gravada, trava por venda (20270119); vitest 5938/5938, lint limpo. PR 245 (4.3) mesclado.
- 4.5 telas e textos; guarda textoProgramasLocaisGuard (ponte, printer, funções); vitest 5942/5942, lint e build limpos. PR 246 (4.4) mesclado.
- 4.6 programas locais: P-10, P-12, P-16; Kora Printer 1.6.0; vitest 5944/5944, node --test do importador 2/2, lint limpo.
- 4.7 R-07 com testes; vitest 5949/5949, lint limpo. PR 247 (4.5) mesclado.
