# Relatório final, Onda 0 da revisão (2026-12-07 e 08)

**Resultado:** as cinco rodadas da Onda 0 estão na main, cada uma com PR, CI verde e, onde mexe em segurança, revisão de segurança antes do merge.

| Rodada | O que muda | PR |
|---|---|---|
| 0.1 Trancar o banco | comandas arquivadas isoladas, função pública de teste de senha apagada, senha de gerente e login com limite no servidor, numeração de NFC-e com guarda certa, funcionário desativado fora do token, escrita de NFC-e só caixa para cima, uma nota autorizada por venda, "pautas" reservado | #221 |
| 0.2 Funções em dia | quatro funções de julho publicadas, ORIGENS_PERMITIDAS criada | #222 |
| 0.3 Venda inteira ou nada | venda numa transação só, tempo real na tabela vendas, carga paginada | #222 |
| 0.4 Fila sem internet | abas sincronizadas e uma drenando por vez, reenvio a cada minuto, lançamento sem duplicar, itens de comanda mesclados no reenvio | #223 |
| 0.5 Rede do salão | prova de chave amarrada ao endereço, preço pelo cardápio, desligar todos os celulares, app preso ao sistema; Kora Printer 1.3.0 e app do garçom 1.1.0 | #224 |

## Em produção
- Migrations 20270105, 20270106 e 20270107 aplicadas e conferidas.
- Quatro funções publicadas e ORIGENS_PERMITIDAS criada.
- O Kora Printer 1.3.0 é publicado pelo workflow ao entrar na main e chega aos computadores pela atualização automática.

## Ficou para depois, com motivo
- Token por aparelho e chave fora da URL do Palm (resto do P-02): Onda 1.
- Bloquear a conta no Auth na hora da desativação (ban): Onda 1, com o X-05.
- Fechamento relendo a sessão do banco: rodada de caixa da Onda 1.
- D-03 e o resto do fiscal: antes de ligar a NFC-e.
- Backup, planos pagos e e-mail próprio: antes do primeiro cliente real.

## Não testado aqui
- O app do garçom 1.1.0 num celular de verdade (só compila no CI).
- O Kora Printer 1.3.0 instalado num Windows com impressora.
