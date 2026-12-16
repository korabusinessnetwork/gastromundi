# Vigia do banco avisa pelo Sentry (Onda 6, tarefa 6.5)

Origem: item 3.1 de `docs/09_BACKLOG/revisao_2026-12/PLANO_DO_QUE_FALTOU.md`. Modo Full Automático.

## Árvore resolvida

- **Canal:** Sentry, que já recebe as falhas do site e das funções e manda e-mail com o alerta de
  "novo problema" (item 1.4 do plano). Sem serviço novo, sem custo.
- **Como sair do banco:** `pg_net`, extensão grátis do Supabase, chamada pela própria conferência
  diária. Alternativa descartada: função de borda agendada, que pediria guardar no banco uma chave
  para chamá-la.
- **Quando avisar:** só quando aparece divergência nova; a que continua aberta já avisou.
- **O que vai no evento:** quantas divergências e os nomes dos objetos; nenhum dado de cliente. Cada
  conjunto de objetos é um problema novo no Sentry (fingerprint), para o alerta disparar de novo.
- **DSN:** no Vault com o nome `vigia_sentry_dsn` (passo do dono). Sem ele, nada acontece.
- **Falha de rede:** vira aviso no log; a conferência nunca cai por causa do aviso.

## Critérios de aceite

1. Evento montado do DSN: endereço, cabeçalho, mensagem em português, só nomes de objetos; DSN fora do
   formato não monta (cenário 80, itens 1 e 2).
2. Sem DSN, nenhuma chamada; com DSN, uma chamada por divergência nova e nenhuma pela mesma
   divergência no dia seguinte (cenário 80, itens 3 a 5).
3. Falha ao avisar não derruba a conferência (cenário 80, item 6).
4. Ninguém de fora chama o aviso nem monta o evento (cenário 80, item 7; guarda).
5. A migration aplica duas vezes e termina com o aceite do vigia (`rodar.sh`, guarda existente).

## Resultado da review (rodada 166)

Aprovado. Cenário 80 com 22 conferências, total 122 sem falha; guarda `vigiaAvisaSentrySqlGuard`
verde. Correção na própria rodada: o cenário contava as chamadas no mesmo comando da conferência e
lia o banco de antes dela; as checagens foram separadas. Não aplicada em produção: liga o `pg_net` e
troca a conferência, então espera a autorização do dono, junto com o DSN no Vault.
