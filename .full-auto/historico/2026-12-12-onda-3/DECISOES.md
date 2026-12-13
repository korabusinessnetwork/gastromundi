# Decisões, Onda 3

- **Escopo:** ficam de fora o que depende de conta ou chave do dono (I-04 proteção da branch, I-06/I-07 Sentry nas funções, I-09 e-mail próprio) e as conferências manuais (P-07, Asaas, Sefaz-RS). Continuam em PENDENCIAS.
- **X-09, opção b:** o dono deixou a escolha aberta e a recomendação era (b). Restringir acesso só diminui exposição e volta fácil, então sigo com (b) sem esperar.
- **3.2:** a regra do banco segue a permissão "Clientes" do app (pessoa, depois cargo, padrão não), para a tela e o banco nunca discordarem. Só o garçom muda; caixa, gerente e admin seguem como antes. O garçom não vincula cliente em lugar nenhum (não tem PDV por padrão), então não precisou de busca só por nome.
- **3.2, endereço na nota:** nenhuma tela lê pending.note, então tirar o endereço não muda nada para quem usa.
- **3.3:** captcha do próprio Supabase (Turnstile), em vez de um limite por IP na função: o cadastro chama o Auth direto do navegador, então só o captcha do Auth cobre esse caminho. Como ele vale para todo login, o token vai em todos (caixa, pautas, cadastro). Widget invisível, só aparece quando a Cloudflare pede.
