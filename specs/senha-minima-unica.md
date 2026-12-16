# Senha mínima única, 8 caracteres em todo lugar (Onda 6, tarefa 6.1)

Origem: item 3.2 de `docs/09_BACKLOG/revisao_2026-12/PLANO_DO_QUE_FALTOU.md`. Modo Full
Automático: a entrevista foi respondida pelo maestro e registrada em `.full-auto/DECISOES.md`.

## Problema

O cadastro pelo site exige 8 caracteres. A tela de funcionários, o cadastro de estabelecimento
pelo Console, as funções do servidor (`manage-user` e `provisionar-estabelecimento`) e o login do
Supabase aceitam 6. A mesma conta tem regra diferente conforme a porta por onde a senha entra.

## Árvore resolvida

- **Qual mínimo?** 8, o que o cadastro pelo site já pede. Nenhuma porta fica mais frouxa que a
  porta pública.
- **Exigir também letras e números em todo lugar?** Não. Só o cadastro pelo site já pedia; para
  funcionário a tela continua mostrando a força da senha, mas o que barra é o tamanho. Pedir mistura
  no PDV deixaria a senha do garçom mais difícil de digitar no ritmo da operação.
- **Senha antiga de 6 caracteres para de funcionar?** Não. O mínimo vale só quando a senha é criada
  ou trocada; o login confere a senha guardada.
- **Onde mora o número?** Numa regra só do navegador, `src/features/sessao/regras/senha.js`; o
  cadastro reexporta. O servidor (Deno) não importa do navegador, então tem a própria constante, e
  um guarda da suíte reprova se as duas divergirem.
- **Login do Supabase (Authentication, mínimo de senha):** mudar exige produção, vai para a
  autorização do dono no fim da onda.

## Critérios de aceite (e como cada um é provado)

1. Tela de funcionários recusa senha nova ou trocada com menos de 8 caracteres, com a frase
   "Use pelo menos 8 caracteres." (teste de componente em `UsuariosTab.test.jsx`).
2. Cadastro pelo Console recusa senha do responsável com menos de 8, com "A senha precisa ter ao
   menos 8 caracteres.", e o campo diz "Mínimo 8 caracteres" (`console.test.js` e
   `NovoEstabelecimentoModal.test.jsx`).
3. O aviso de senha fraca continua só avisando a partir de 8 caracteres
   (`NovoEstabelecimentoModal.test.jsx`).
4. Servidor recusa senha com menos de 8 na criação e na troca (`provisionamentoValidacao.test.js`,
   que testa a regra compartilhada `validacaoProvisionamento.ts`).
5. Guarda: o `MIN_SENHA` do servidor é igual ao do navegador (teste novo).
6. Suíte, lint e `deno check` das duas funções sem erro novo.

## Fora de escopo

Publicar as funções e mudar o mínimo do login do Supabase (autorização do dono).

## Resultado da review (rodada 163)

Aprovado. Critérios 1 a 5 em sim, com os testes citados (44 arquivos e 858 testes nas áreas
tocadas, verdes; vermelhos antes pelo motivo certo). Critério 6: lint limpo; `deno check` do
arquivo compartilhado que mudou (`_shared/validacaoProvisionamento.ts`) sem erro. A checagem das
duas funções inteiras não rodou nesta sessão: a rede bloqueia `esm.sh`, de onde elas importam o
cliente do Supabase. A mudança no servidor é uma constante.
