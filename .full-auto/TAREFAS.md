# Onda 3 (2026-12-12)

- [x] 3.1 Renovação manual no Console conta a partir do maior entre o vencimento e hoje, como a recarga online. Pronto: teste de regra e guarda da migration, suíte verde.
- [x] 3.2 Garçom vê só o nome do cliente (X-09, opção b, LGPD): leitura do cadastro completo fica com caixa, gerente e admin; o garçom continua achando o cliente pelo nome; o endereço da entrega sai do espelho da comanda. Pronto: teste por papel no banco (transação desfeita) e telas do garçom funcionando.
- [x] 3.3 Captcha pronto para ligar no cadastro (I-10): Cloudflare Turnstile atrás de uma variável; sem a chave, nada muda. Pronto: teste com e sem chave, passo a passo nas pendências.
- [~] 3.4 Produção: aplicar as migrations da onda com autorização do dono, conferir no banco, mesclar.
