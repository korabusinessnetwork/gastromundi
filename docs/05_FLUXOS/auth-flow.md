# Fluxo de Autenticação — GastroMundi

## Objetivo
Documentar o fluxo completo de autenticação do GastroMundi: cadastro, login, logout, recuperação de senha e verificação de e-mail.

## Contexto
Autenticação é gerenciada pelo Supabase Auth. O fluxo usa JWT com refresh token automático. O frontend detecta o estado de sessão via listener do Supabase SDK.

## Regras Gerais
- Usuário não autenticado é redirecionado para `/login` ao tentar acessar rota protegida
- Sessão é mantida via cookie HttpOnly gerenciado pelo Supabase
- Token de refresh é renovado automaticamente pelo SDK
- Logout invalida a sessão no servidor e limpa o estado local

## Validações
- E-mail deve ser verificado antes de acessar funcionalidades protegidas
- Link de verificação expira em 24 horas
- Link de recuperação de senha expira em 1 hora
- Tentativas de login com falha (> 5) disparam bloqueio temporário

## Permissões
- Qualquer usuário não autenticado pode acessar: `/login`, `/register`, `/forgot-password`
- Rotas protegidas exigem sessão válida

## Exceções
- Usuário pode continuar usando o produto com e-mail não verificado por até 24h (grace period)
- A operação técnica pode usar `service_role` apenas em scripts de manutenção (nunca via frontend)

## Auditoria
- Login, logout e falhas de autenticação devem ser registrados com IP e timestamp
- Alterações de senha geram notificação por e-mail

## Eventos
- `auth.signup` — novo usuário criado
- `auth.login` — sessão iniciada
- `auth.logout` — sessão encerrada
- `auth.password.reset.requested` — recuperação solicitada
- `auth.password.reset.completed` — senha alterada com sucesso
- `auth.email.verified` — e-mail verificado
- `auth.login.failed` — tentativa de login com falha

## Configurações Futuras
- OAuth: Google, GitHub, Microsoft
- Magic Link (login sem senha)
- Autenticação de dois fatores (TOTP)
- SSO corporativo (SAML)

## Casos de Uso
- UC01: Usuário novo se cadastra com e-mail e senha
- UC02: Usuário existente faz login
- UC03: Usuário esqueceu a senha e solicita recuperação
- UC04: Usuário verifica e-mail após cadastro
- UC05: Usuário encerra sessão

## Critérios de Aceite
- [ ] Cadastro cria usuário no Supabase Auth e perfil em `public.profiles`
- [ ] E-mail de verificação é enviado após cadastro
- [ ] Login com credenciais inválidas retorna erro claro
- [ ] Rota protegida redireciona para login se não autenticado
- [ ] Logout limpa sessão e redireciona para `/login`
- [ ] Link de recuperação de senha funciona e expira corretamente

---

## Fluxo: Cadastro

```
[Tela /register]
    │
    ├── Preenche: nome, e-mail, senha
    │
    ├── Valida: e-mail único, senha forte
    │
    ├── [Supabase] supabase.auth.signUp()
    │       │
    │       ├── Sucesso → cria perfil em public.profiles
    │       │         → envia e-mail de verificação
    │       │         → redireciona para /verify-email
    │       │
    │       └── Erro → exibe mensagem de erro
```

## Fluxo: Login

```
[Tela /login]
    │
    ├── Preenche: e-mail, senha
    │
    ├── [Supabase] supabase.auth.signInWithPassword()
    │       │
    │       ├── Sucesso → redireciona para /dashboard
    │       │
    │       └── Erro (credenciais inválidas) → exibe erro
    │               └── > 5 falhas → bloqueio temporário + alerta
```

## Fluxo: Aviso de sessão expirando (inatividade)

```
[login]
    │
    └── contagem de inatividade (30 min) — qualquer atividade zera:
        mousemove, teclado, clique, toque, roda do mouse, rolagem
            │
            ├── 28 min sem atividade → aviso "Você ainda está aí?"
            │       com o tempo restante correndo (2:00 → 0:00)
            │       │
            │       ├── "Continuar conectado", ou qualquer atividade
            │       │        → aviso some e a contagem recomeça do zero
            │       │
            │       └── nada acontece → 30 min → logout
            │
            ├── outra aba da mesma conta foi usada há menos de 30 min → sem aviso e
            │       sem logout: a contagem segue do último uso em qualquer aba
            │
            └── teto absoluto de 8h desde o login → logout mesmo em uso
                    (com outra aba da mesma conta em uso, só esta aba sai)
```

---

## Sessão no app real (estado atual)

O login é pelo **Supabase Auth** (`supabase.auth.signInWithPassword`, em
`src/features/sessao/dados/auth.js`, chamado por `src/context/SessaoProvider.jsx`).
Não há login próprio contra tabela.

1. **Identidade com namespace por estabelecimento** (ADR-009). O operador digita só
   o usuário; o app monta o e-mail do Auth como `usuario@slug.local`, com o slug do
   subdomínio (`emailDoLogin` em `src/lib/tenantSlug.js`). Assim o mesmo nome de
   usuário existe em estabelecimentos diferentes. Slug inválido não vai à rede e a
   tela fala do endereço, não da senha.
2. **Tentativas contadas no banco.** Antes do `signInWithPassword`, o app consulta
   as funções `login_tentativas_*` (`src/features/sessao/dados/loginTentativas.js`).
   O contador em `localStorage` é só o eco da última resposta do servidor, para a
   tela responder na hora; se a função não responder, ele assume (falha aberta).
   Só a recusa do servidor conta: rede, prazo e erro de 500 para cima
   (`servidorNaoRespondeu`, em `src/features/sessao/regras/`) dizem que não deu para
   falar com o servidor, sem gastar tentativa.
3. **Papel e estabelecimento no token.** O hook `public.custom_access_token_hook`
   (migration `20260723_multitenant_fase1_users_hook.sql`) grava
   `app_metadata.gastro_role` e `app_metadata.tenant_id` no JWT a partir da tabela
   `users`. As policies de RLS leem dali (`tenant_atual_id()`), e o app lê o
   estabelecimento do mesmo token. `app_metadata` não é editável pelo usuário, ao
   contrário de `user_metadata`. O super-admin `plataforma` tem `tenant_id` nulo.
4. **Perfil do app.** Depois do login, o app lê o perfil ativo em `users` pelo
   `auth_id` (`src/features/sessao/dados/usuarios.js`, com colunas nomeadas). Sem
   perfil ativo, sai do Auth e recusa a entrada.
5. **Relógio do turno.** Além da sessão do Supabase, o app guarda em
   `sessionStorage` (`kora_session`) o perfil e a hora do login, que é o relógio do
   teto de 8 horas. Por viver em `sessionStorage`, o teto vale por aba.
6. **Saída.** Toda saída (o botão, a inatividade, o teto de 8 horas, o Sair em outra
   aba, a outra aba que entrou em outro estabelecimento) passa por `encerrarSessao`:
   zera o que mora no `SessaoProvider`, esquece o que é do estabelecimento fora do
   React, pausa o tempo real e muda a chave de `DadosDoEstabelecimento`
   (`src/context/AppContext.jsx`), que monta do zero os outros provedores e as telas.
   **Provedor novo com dado do estabelecimento entra ali dentro**, e código que espera
   uma resposta e escreve fora deles confere `acompanharSessao()` antes. A saída vale em
   todos os aparelhos do usuário; enquanto o servidor não responde, a marca
   `kora.saida.v1` (`src/utils/session.js`) faz qualquer página do sistema que abra neste
   navegador apagar o token e mostrar o login, e leva junto, na hora, as outras abas. A fila sem
   internet é do aparelho e atravessa a saída, e o aviso do que não saiu no papel
   (`avisosDaImpressao`, `memoriaDaPonte`) é guardado por estabelecimento até alguém
   ler. O que é gravado depois de esperar o banco pergunta antes, em `useOffline`: dinheiro,
   baixa de estoque da venda, comanda, produto, tipo da categoria, cliente, configuração e
   importação perguntam `aindaComQuemPediu()` (o que ainda não pergunta está na seção 9 de
   `specs/troca-de-login-sem-dado-do-anterior.md`; a
   venda e o pedido de quem saiu vão para a fila, com o carimbo dele; o que não tem fila, como
   a retirada, o produto e o ajuste, devolve erro), e evento e atividade,
   `aindaNesteEstabelecimento()`. Nos provedores, evento, atividade e falha saem por
   `useRegistrosDaqui()`.
7. **Um token para todas as abas.** O token é do navegador, e cada aba tem o seu
   `kora_session`. Por isso o tempo real começa desligado e só liga com alguém em uso
   nesta aba, e a aba aberta com o token de outra conta vai para a tela de login, sem
   encerrar a outra (nem ela, nem a inatividade ou o Sair dela). Quem apaga o token à mão
   não avisa ninguém: cada aba ouve o armazenamento (`aoSairEmOutraAba`) e sai quando a
   marca aparece ou o token some. A aba que não ficou sabendo não grava como visitante:
   `useOffline` responde não, e a venda e o pedido vão para a fila.
8. **Página sem login.** O cardápio público e o site da Kora dividem o navegador com quem
   trabalha. Eles não abrem a sessão, não contam a inatividade e não apagam nada
   (`paginaSemLogin`, em `src/features/sessao/regras/`). **Página nova aberta a visitante
   entra nessa lista**, e um teste cobra.
9. **Abrir sem falar com o servidor.** Com o token vencido e a renovação sem resposta
   (navegador sem internet, link do provedor caído, servidor de login fora do ar), a aba
   que já tinha alguém abre com a cópia do aparelho. Só a recusa do servidor, a falta do
   token, a outra conta, a marca de saída e o teto de 8 horas levam ao login. Quando o
   login é renovado, a fila sobe, e só então a tela oferece recarregar
   (`AvisoInternetVoltou`). A cópia não tem as vendas: até recarregar, o caixa não fecha,
   não registra retirada e não mostra o Saldo do dia (`faltamVendas`). A tela não é relida sozinha: a lista que chegasse apagaria o que a
   pessoa acabou de lançar.
10. **Ninguém trabalhando vira visitante.** O supabase-js pergunta a sessão antes de cada
   pedido e, com a renovação sem resposta, manda com a chave pública. Ele guarda essa falha
   por 60 segundos, então faz isso com a internet já de volta. O banco recusa a venda e
   devolve lista vazia sem erro. `naoPedirComoVisitante` (`src/features/sessao/dados/auth.js`)
   faz a pergunta falhar, e o pedido vira falha de internet: a venda vai para a fila, a fila
   espera e a leitura não apaga nada. Vale para todo pedido do cliente do Supabase, sem quem
   chama lembrar, e só com alguém na tela desta aba (não pela sessão guardada, que vence
   em 8 horas de relógio mesmo com o aparelho dormindo).
11. **Saída automática e outras abas.** O clique em Sair vale para todas. A inatividade conta
   por conta, e não por aba: cada aba anota a hora do último uso em `kora.atividade.v1`
   (`useInatividade`, em `src/features/sessao/hooks/`), e só vence quando nenhuma foi usada em
   30 minutos. Fechar a aba apaga a anotação dela. O teto de 8 horas é da aba: com outra aba da mesma conta em uso, só ela sai, sem
   apagar o token nem a cópia do aparelho. Com o token de **outra** conta no navegador, sair
   tira só esta aba se alguém usou aquela conta nos últimos 30 minutos; senão, tranca o
   aparelho, sem encerrar aquela conta nos outros. A saída automática (falta de uso, 8 horas) deixa na marca de
   quem é, e não derruba a aba de outra conta sem internet.

As regras de tempo em vigor, todas em `src/utils/session.js`:

| Constante | Valor | O que faz |
| --- | --- | --- |
| `SESSION_MS` | 8 h | Teto absoluto desde o login. Vence mesmo com o operador usando o sistema, cobre o turno inteiro. É da aba: com outra da mesma conta em uso, só ela sai. Quem não deixa a sessão viver de um dia para o outro é a falta de uso, que vale para todas. |
| `IDLE_MS` | 30 min | Inatividade. Qualquer atividade zera a contagem, nesta aba ou em outra da mesma conta. |
| `AVISO_INATIVIDADE_MS` | 2 min | Quanto antes do fim da inatividade o aviso aparece. |
| `MAX_ATTEMPTS` | 5 | Tentativas de login erradas antes do bloqueio (o número que vale é o do banco; este é o do contador local de reserva). |
| `LOCKOUT_MS` | 2 min | Duração do bloqueio. |
| `JANELA_TENTATIVAS_MS` | 15 min | Janela em que as tentativas erradas são contadas. |

### Por que existe o aviso

A sessão vencia calada: em horário de pico o operador voltava do salão, tocava na
tela e caía no login sem entender por quê — às vezes no meio de um atendimento.
Agora, faltando 2 minutos, aparece um aviso central com o tempo correndo e um botão
grande "Continuar conectado".

- **Um cronômetro só.** O aviso e o logout nascem do mesmo `reset` dentro de
  `useIdleTimer` (`src/utils/hooks.js`), então não têm como sair de sincronia. Ele é o
  despertador; quem decide é a hora do último uso, dividida entre as abas (item 11).
- **Não pede decisão de quem só voltou a trabalhar:** mexer no mouse, digitar,
  tocar na tela, rolar ou usar a roda já derruba o aviso e reinicia os 30 minutos.
  O botão existe para o PDV de toque e para dar uma ação óbvia a quem está olhando.
- **O contador conta pelo relógio**, não somando ticks: aba em segundo plano faz o
  navegador atrasar timers, e um contador por subtração mentiria sobre o tempo que sobra.
- Componente: `src/components/shared/AvisoSessao.jsx` (+ `.css`), montado uma vez
  dentro do `AppProvider`, do mesmo jeito que o `IndicadorRede`.

## Fluxo: Recuperação de Senha

```
[Tela /forgot-password]
    │
    ├── Informa e-mail
    │
    ├── [Supabase] supabase.auth.resetPasswordForEmail()
    │
    ├── E-mail enviado (com link de 1h)
    │
    ├── [Link no e-mail] → /reset-password?token=...
    │
    ├── Informa nova senha
    │
    └── [Supabase] supabase.auth.updateUser({ password })
            │
            ├── Sucesso → redireciona para /login
            └── Erro (token expirado) → orientar re-solicitação
```
