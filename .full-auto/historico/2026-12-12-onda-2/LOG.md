# Log

- 2.1 espelho da produção (20270111) e guarda de search_path ajustado; vitest 5806/5806, lint limpo.
- 2.2 migration 20270112 (trava RESTRICTIVE nas 11 tabelas) e guarda; aplicação em produção espera a autorização da Onda 2.
- 2.3 fuso do estabelecimento em datas, relatórios, períodos do Financeiro, fechamento e horário do delivery; vitest 5821/5821, lint e build limpos.
- 2.4 D-08, D-09 no Palm e X-12 com testes; vitest de src/lib, src/context e src/pages verdes.
- 2.5 P-05 e P-07 com teste; vitest 5835/5835.
- 2.6 documentação M-03 a M-17 por duas frentes paralelas, revisada pelo maestro; guardas de travessão e emoji verdes.
- Teste ImpressaoAcoes instável: chamava o Kora Printer pela rede; agora usa mock. Suíte 5835/5835 duas vezes seguidas.
- Produção (autorizada pelo dono, "pode produzir"): aplicadas 20260921, 20270112 e 20270113. Conferido: nenhuma tabela com tenant_id e policy fica sem trava RESTRICTIVE; admin, caixa e garcom não veem linha de outro estabelecimento em users, assinaturas e configuração fiscal; a função do limite do delivery é a nova; o registro gravado como "outra_pessoa" sai com o usuário do login. Kora Printer 1.5.0 publicado pelo CI ao entrar na main.
