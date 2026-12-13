# Pendências do Matheus

- **[resolvido na Onda 3, opção b, migration 20270117] Decidir se o garçom continua vendo o cadastro completo de clientes** (CPF, telefone, endereço, aniversário). Hoje ele tem a permissão "Clientes" por padrão. Opções: (a) manter; (b) o garçom passa a ver só o nome, e o cadastro completo fica com caixa, gerente e admin (recomendado pela LGPD).
- **Exigir CI verde antes de entrar na main (I-04).** Esta sessão não tem permissão para mudar a proteção da branch (403). No GitHub: Settings, Branches, regra da main, ligar "Require status checks to pass before merging" e marcar "Lint, testes e build". Confirma quando um PR com teste quebrado não puder ser mesclado.
- **[I-06 feito em 2026-12-13] Alerta do Sentry (I-07):** as funções do servidor já mandam as falhas inesperadas para o mesmo projeto do Sentry do site (segredo SENTRY_DSN nas funções). Falta você, no Sentry, em Alerts, criar um alerta de "novo problema" com aviso por e-mail, e conferir que o primeiro aviso chega. Os eventos das funções aparecem com a etiqueta `funcao`. Não consegui disparar um evento de teste daqui: este ambiente não alcança o Sentry, e publicar uma função só de teste foi barrado.
- **E-mail próprio para a confirmação de cadastro (I-09).** O servidor de teste do Supabase manda 2 e-mails por hora. Antes do primeiro cliente real: criar conta num serviço com plano grátis (por exemplo Resend, 3 mil por mês) e colar host, usuário e senha SMTP em Supabase, Authentication, SMTP Settings.
- **Captcha no login e no cadastro (I-10), pronto para ligar.** O código já pede o token em todo login e cadastro; sem a chave, nada muda. Atenção: o captcha do Supabase vale para TODO login (inclusive o do caixa e o do garçom), por isso as duas chaves têm de entrar juntas. Passo a passo, gratuito:
  1. No painel da Cloudflare, Turnstile, "Add site": nome KORA, domínios kora.codes e os subdomínios dos estabelecimentos (ou o domínio raiz), modo "Managed".
  2. Na Vercel, Settings, Environment Variables: VITE_TURNSTILE_SITE_KEY com a chave PÚBLICA (Site Key), em Production. Ainda não publique.
  3. No Supabase, Authentication, Attack Protection (Bot Protection): ligar captcha, provedor Turnstile, colar a chave SECRETA (Secret Key) e salvar.
  4. Logo em seguida, na Vercel, refazer o deploy de produção (Redeploy) para a chave pública entrar no site.
  5. Conferir: entrar como garçom, como admin e criar uma conta em /comecar. Se o login falhar com "Não conseguimos confirmar que você não é um robô", desligue o captcha no Supabase (passo 3) e me avise.

## Onda 2, achados da rodada de documentação (2.6)

- **[resolvido em 2026-12-12, decisão 048] M-09, cliente bloqueado não paga sozinho:** hoje o bloqueio total esconde a tela Minha assinatura; o cliente só volta sozinho se um pagamento chegar pelo aviso do Asaas. Escolher: (a) deixar a tela de pagamento aberta durante o bloqueio, ou (b) registrar que renovação de bloqueado passa pelo suporte. Detalhe em docs/03_REGRAS_DE_NEGOCIO/ASSINATURA.md.
- **[resolvido em 2026-12-12, boleto liberado, migration 20270115] M-10, boleto na recarga:** o cadastro aceita boleto e a recarga não, sem motivo registrado. Escolher: liberar boleto na recarga ou explicar na tela.
- **[resolvido em 2026-12-12, migration 20270114 e botão no Console] Isenção:** o status que a tela usa (sincronizar_status_assinatura) não olha isento_ate, e nenhuma tela chama definir_isencao_tenant. Conferir antes de dar a primeira isenção.
- **[resolvido na Onda 3, migration 20270116] Renovação manual no Console:** soma um ciclo ao vencimento atual, não a hoje; um estabelecimento atrasado mais de um ciclo pode continuar bloqueado depois de uma confirmação.
- **Asaas:** os nomes de eventos e menus do runbook docs/05_FLUXOS/ativar-asaas.md não foram conferidos na documentação atual do Asaas.
- **NFC-e:** os avisos "confirmar com a Sefaz-RS" do checklist continuam valendo.
- **P-07:** conferir num computador com Windows e impressora USB que, desligada, ela aparece como offline e o Kora Printer mostra "A impressora não responde".

## Onda 4

- **Antes de ligar a NFC-e para um cliente:** falta reenviar as notas pendentes pela tela (botão em Notas emitidas) e, de preferência, um reenvio automático para todos os estabelecimentos (M-02). Hoje o reenvio só acontece chamando a função à mão. É trabalho de código; me peça quando a NFC-e for entrar.
- **Kora Printer, próxima rodada própria:** token por celular com "desligar este celular" e confirmação na janela para o primeiro vínculo (P-02 e P-19). Precisa de teste num celular Android de verdade com o app do garçom.

## Onda 5

- **Kora Printer, volta de versão (P-12):** conferir num Windows, na primeira atualização depois da 1.7.0, que a versão nova abre normalmente e que nenhum aviso de "voltou para a versão" aparece. Para testar o retorno de propósito, só com uma versão de teste que não abre; não é preciso fazer isso agora.
- **Kora Garçom 1.2.0 e Kora Printer 1.7.0 (P-02 e P-19):** testar num Android de verdade: (1) ligar um celular com o código e confirmar que ele aparece em Celulares dos garçons, na janela do Kora Printer; (2) tocar em Desligar e confirmar que ele para de mandar pedido; (3) num computador novo, abrir o sistema e confirmar que a janela pergunta "Liberar o sistema KORA neste computador?" com o endereço certo. Celulares já ligados antes continuam funcionando sem refazer nada.
