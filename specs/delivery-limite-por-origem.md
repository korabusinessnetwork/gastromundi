# Limite de pedidos por aparelho e por origem na vitrine (Onda 6, tarefa 6.6, X-14)

Origem: item 3.6 de `docs/09_BACKLOG/revisao_2026-12/PLANO_DO_QUE_FALTOU.md`. Modo Full Automático.

## Árvore resolvida

- **Por quê:** quem trocava de telefone a cada pedido passava pelos freios por telefone e podia, sozinho,
  ocupar o teto de 20 por minuto do estabelecimento, travando os pedidos de verdade.
- **Por aparelho:** a vitrine já manda `dispositivo_id`; 5 em 10 minutos. Pode ser trocado por quem
  sabe, mas segura o abuso simples, e cliente de verdade não chega perto.
- **Por origem de rede:** 10 em 10 minutos, folgado porque escritório e rede de celular põem muita
  gente atrás do mesmo endereço. Barrar cliente de verdade custa venda; o número privilegia não barrar.
- **De onde vem a origem:** `request.headers` (cf-connecting-ip, primeiro do x-forwarded-for,
  x-real-ip). Se o cabeçalho for forjável, quem forja só volta ao que era antes; cliente de verdade
  não é prejudicado. Sem cabeçalho, o freio de origem não age.
- **LGPD:** o banco guarda md5(estabelecimento | endereço), nunca o endereço, numa tabela só do
  servidor, e apaga o que passa de uma hora.
- **Recado:** "Muitos pedidos feitos daqui em pouco tempo. Aguarde alguns minutos e tente de novo, ou
  fale com o estabelecimento." A vitrine já mostra o recado de recusas `check_violation`.

## Critérios de aceite

1. Sexto pedido do mesmo aparelho em 10 minutos recusado com o recado; outro aparelho passa (cenário 90).
2. 11º pedido da mesma origem recusado; outro estabelecimento e outra origem passam; só a impressão é
   guardada (cenário 90).
3. Cabeçalho da Cloudflare vem primeiro; endereço inválido ou ausente não limita (cenário 90).
4. Impressão com mais de uma hora é apagada (cenário 90).
5. Visitante e usuário logado não leem as impressões nem a origem (cenário 90, guarda).
6. Tabela nova descrita no `schema.sql`, migration aplica duas vezes e termina com o aceite do vigia.

## Resultado da review (rodada 167)

Aprovado. Cenário 90 com 13 conferências, total 135 sem falha; `src/lib` 107 arquivos e 1185 testes.
Não aplicada em produção: muda o freio de pedidos de clientes, espera a autorização do dono. Depois de
aplicada, vale conferir num pedido real que a origem chega (o cabeçalho exato do Supabase não foi
visto daqui).
