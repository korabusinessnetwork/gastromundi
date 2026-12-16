# O que faltou da revisão de segurança de dezembro de 2026

Montado em 2026-12-16, depois de aplicar em produção o vigia do banco (20270121) e as duas
regras que não tinham chegado (20270122). O estado de cada item foi conferido no repositório e,
quando dava, na produção, só em leitura.

## Andamento (Onda 6, 2026-12-16)

A seção 3 foi feita em código na Onda 6 do modo Full Automático (`.full-auto/`): 3.1 na migration
20270126, 3.2 na regra `src/features/sessao/regras/senha.js`, 3.3 na conferência
`CONFERENCIA_DOS_DADOS_MANUAIS.md` e na migration 20270125, 3.4 e 3.5 nas migrations 20270123 e
20270124 e no banco de testes, 3.6 na migration 20270127. O que precisa de produção, de painel, de
custo ou de aparelho está em `.full-auto/PENDENCIAS-DO-MATHEUS.md`.

## O que fechou hoje

- **X-16, produção diferente do repositório.** O vigia do banco roda todo dia às 6h17 de
  Brasília e avisa no Dashboard do Console. Referência inicial com 460 objetos, zero divergências.
- **Duas regras que nunca tinham chegado à produção**, achadas na comparação de hoje: o garçom
  lia a identidade fiscal do estabelecimento, e o caixa não gravava o endereço da Ponte.
- **Regras de plano por módulo:** ficam de fora por decisão do dono (decisão 050, um plano só).
- **I-15, rotina de arquivamento:** já roda. A última execução foi em 13/12, com sucesso.

## 1. Para o dono, grátis, no painel (em ordem)

| # | O que | Por que | Onde | Estado conferido hoje |
|---|---|---|---|---|
| 1.1 | Fechar a conexão direta ao banco (I-20) | O banco aceita conexão direta de qualquer endereço da internet; quem descobrir a senha do banco entra de qualquer lugar. O sistema não usa conexão direta (o site, as funções e o Console passam pela API), então nada quebra | Supabase, Database, Settings, Network Restrictions: deixar só o seu IP, ou nenhum | Aberto para qualquer endereço |
| 1.2 | Captcha no login e no cadastro (I-10) | Barra robô testando senha. O código já está pronto | Passo a passo em `.full-auto/PENDENCIAS-DO-MATHEUS.md` | Desligado |
| 1.3 | Exigir testes passando antes da main (I-04) | Hoje um push com teste quebrado vai para produção | GitHub, Settings, Branches, regra da main, "Require status checks to pass", marcar "Lint, testes e build" | Não conferido daqui (sem permissão) |
| 1.4 | Alerta do Sentry (I-07) | As falhas do servidor já chegam ao Sentry, mas ninguém é avisado | Sentry, Alerts, alerta de "novo problema" por e-mail | Não conferido daqui |
| 1.5 | E-mail próprio de confirmação (I-09) | O e-mail de teste do Supabase manda 2 por hora; o terceiro cadastro da hora não recebe a confirmação | Conta grátis no Resend (3 mil por mês), depois Supabase, Authentication, SMTP Settings | Sem SMTP próprio |
| 1.6 | Token do Supabase desta sessão | Vale para a conta inteira do Supabase e fica guardado no ambiente da nuvem | Supabase, Account, Access Tokens: apagar "Claude vigia" quando não precisar mais | Ativo |

## 2. Antes do primeiro cliente pagante (custo, decisão do dono)

| # | O que | Custo aproximado | Impacto | Recomendação |
|---|---|---|---|---|
| 2.1 | Backup do banco (I-01) | Supabase Pro, cerca de US$ 25 por mês, com backup diário de 7 dias | Hoje não há nenhum backup: um erro ou um ataque apaga os dados de todos os estabelecimentos sem volta | Agora, antes de cobrar o primeiro cliente |
| 2.2 | Vercel Pro (I-12) | Cerca de US$ 20 por mês | O plano grátis da Vercel proíbe uso comercial | Junto com o primeiro cliente pagante |
| 2.3 | Banco separado para teste e prévia (I-05) | Grátis enquanto a conta ficar no plano grátis; cerca de US$ 10 por mês por projeto depois do Pro | Hoje a prévia de uma branch grava no banco dos clientes, e não há onde ensaiar migration | Mais para frente, quando a equipe crescer |
| 2.4 | Assinatura de código do Kora Printer (P-13) | Certificado de assinatura, a partir de cerca de US$ 200 por ano | O Windows avisa "editor desconhecido" ao instalar | Mais para frente |

## 3. Código, sem custo (posso fazer)

| # | O que | Por que |
|---|---|---|
| 3.1 | Aviso do vigia por e-mail, pelo Sentry | Hoje o aviso só aparece quando o Console é aberto. Com o alerta do item 1.4 ligado, uma divergência viraria e-mail |
| 3.2 | Senha mínima igual em todo lugar | O cadastro pelo site exige 8 caracteres; o servidor e o login do Supabase aceitam 6 |
| 3.3 | Conferir os dados das migrations "rodar manualmente" | A comparação de hoje cobriu a estrutura do banco. Migrations que gravam dados (cadastros iniciais, correções) não foram conferidas, e duas de estrutura dessa mesma leva tinham ficado para trás |
| 3.4 | Banco local de testes mais parecido com a produção | Postgres 17 como a produção, tabela `itens_fiscal` no núcleo e os 6 erros de montagem corrigidos, para os testes locais pegarem mais |
| 3.5 | Repositório igual à produção na coluna `fator_consumo_estoque` | Em produção ela tem 4 casas decimais; no repositório, precisão livre. Migration sem efeito em produção |
| 3.6 | Limite de pedidos por aparelho na vitrine do delivery (X-14, parcial) | Hoje há teto por estabelecimento; trocar de número de telefone ainda deixa mandar pedido falso dentro do teto |

## 4. Testes em aparelho de verdade (dono)

Já descritos em `.full-auto/PENDENCIAS-DO-MATHEUS.md`:

- Kora Garçom 1.2.0 e Kora Printer 1.7.0 num Android: ligar e desligar um celular, e a pergunta
  de liberação num computador novo (P-02 e P-19).
- Kora Printer num Windows: impressora desligada aparece como offline (P-07) e a primeira
  atualização depois da 1.7.0 abre normalmente (P-12).

## 5. Decisões registradas que não pedem ação agora

- **P-14:** o app do garçom continua aceitando endereço sem https na rede local; o Android não deixa
  liberar só redes privadas, e a navegação restrita do app é a defesa.
- **Limite do vigia:** quem tem acesso de dono ao banco consegue aceitar uma mudança à mão. Cada
  aceite fica registrado em `vigia_aceites`, com a lista do que mudou.
