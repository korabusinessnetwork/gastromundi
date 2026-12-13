# Triagem da Onda 4 (2026-12-13)

## Frentes 1 a 3 (banco, servidor, dados)

Abertos ou parciais:
- Antes de ligar a NFC-e: D-03 (nota que falha trava a fila), S-03 (emitir-nfce confia na venda do corpo), S-04 (corrida de duas notas), S-08 (fila de reenvio entope), S-09 (inutilização sem teto), S-11 (URLs da SEFAZ vindas da config).
- Banco: B-15 (funções com GRANT largo), B-16 (CHECK de dinheiro não negativo), B-17 (FK composta, anotado), B-18 (chave de acesso única global), B-19 (índices redundantes e faltando).
- Servidor: S-12 (texto cru de erro na tela), S-14 (Jarvas gasta cota antes da chave, nome fixo, estoque inteiro), S-15 (req.json sem catch, senha sem limite no update_password, active === false), S-16 (estorno já feito conta como não devolvido).
- Dados: D-09 parcial (índice único de comanda aberta), D-10 parcial (fallback para sales e silêncio), D-12 parcial (caixa nasce aberto), D-14 (tempo real sem status), D-16 (trava por usuário e não por aparelho), D-17 (select sem colunas), D-18 (erro ignorado), D-19 (snapshot e cache sem carimbo), D-20 (fechamentos sem limite), D-21 (chave do Jarvas sem estabelecimento).
- Dependem do dono ou de produção: S-02, S-13, B-20 (feitos segundo os logs), D-15 (Broadcast, I-14).

## Frentes 4 a 6 (regras, telas, programas locais)

Abertos ou parciais: R-01 (NFC-e sem desconto/taxa, inativo hoje), R-07 (cancelar venda não devolve estoque nem cancela nota), R-14 (filtro de vendas da sessão copiado, SaldoModal pelo dia do aparelho), R-15 (PDV.md e ESTOQUE.md desatualizados), R-16 ("Tudo" mostra só 90 dias sem aviso), T-07 (sino do Jarvas cobre conteúdo), T-08 (alvo pequeno de remover observação), T-10 (jargão na tela), T-11 (travessão em mensagens das funções), T-12 (ícones do Mais no Palm), T-13 (placeholder da busca de comanda), T-14 (título do popup), T-15 (KPI de estoque e botão), T-16 (cores fixas), P-02 (token único para todos os celulares), P-10 (tentativas por código, não por IP), P-11 (nome no anúncio UDP), P-12 (atualizador sem timeout e sem limpeza), P-14 (cleartext liberado para todos os hosts), P-15 (bot importa do src), P-16 (bot sem fila e sobrescreve arquivo), P-17 (senha do bot, dono), P-18 (travessão em ponte, guardas só em src), P-19 (primeiro vínculo aceita qualquer origem).
Dependem do dono: P-07 (máquina real), P-13 (assinatura de código, custo).

## Frentes 7 a 9 (infra, segurança, docs)

Abertos ou parciais: X-13 (assinatura_ativa e tenant_tem_modulo sem conferir quem chama), X-10 (auth_id editável), X-11 (contingência e próximo número sem papel), X-14 (vitrine atualiza cliente existente, sem teto por estabelecimento), X-17 (papel padrão garçom no hook, senha sem limite no update_password, fotos do delivery para qualquer logado), X-08 parcial (sales sem trava de UPDATE), X-16/I-03 parcial (sem conferência periódica), I-02 parcial, I-11 (Jarvas sem teto global e manda estoque inteiro), I-15 (rotina de arquivamento sem conferência), I-16 (audit só na raiz), I-19 (lembrete do xlsx), I-22 (sem statement_timeout), M-01 e M-02 (críticos de doc), M-18 a M-22.
Dependem do dono: I-01 backup, I-04, I-05, I-06, I-07, I-08, I-09, I-10 chaves, I-12, I-14, I-20.
