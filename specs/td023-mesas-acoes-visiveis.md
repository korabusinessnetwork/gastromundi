# TD023, editar e remover mesa sempre à vista no cadastro de mesas

## 1. Escopo
No cadastro de mesas (Configurações, Mesas), cada cartão mostra os botões de editar e remover o tempo
todo, sem depender do mouse em cima, com alvo um pouco maior para o toque.

## 2. Fora de escopo
- Arrastar mesa pela tela de toque: o arrastar do navegador não funciona com o dedo, e isso é outra
  mudança, maior.
- Mapa de mesas do PDV: o TD023 é do cartão do cadastro.

## 3. Origem e decisões que este item honra
- Pedido do dono (2026-12-16): "corrige o TD023 das mesas". Item em `docs/09_BACKLOG/tech-debt.md`.
- Princípio nº 1: a ação não pode ficar escondida de quem não sabe que ela existe, e o PDV é de toque.
  Entrevista pulada: o débito já define o comportamento.
- Sempre à vista, e não "toque para mostrar": a forma mais óbvia, sem passo escondido.
- Editar num canto e remover no outro, para os dois não cobrirem o número da mesa.
- Remover continua pedindo confirmação (janela já existente).

## 4. Arquivos afetados
- `src/features/mesas/desktop/CardMesaAdmin.jsx` e `MesasAdmin.css`
- `src/features/mesas/desktop/MesasAdmin.test.jsx`
- `scripts/screenshots-refatoracao.mjs` (o roteiro de fotos passava o mouse para achar o botão)

## 5. Critérios de aceite
1. Sem passar o mouse, o cartão da mesa 1 tem os botões "Editar mesa 1" e "Remover mesa 1". Prova:
   teste "editar e remover aparecem sem passar o mouse".
2. Editar pelo cartão abre a janela da mesa sem passar o mouse. Prova: teste "editar pelo botão do
   cartão abre a janela".
3. Remover continua pedindo confirmação antes de excluir. Prova: teste "excluir pede confirmação".
4. Os botões não cobrem o número nem a capacidade. Prova: foto `app-configuracoes-mesas` do roteiro.
5. Botões de 26 por 26 pixels, antes 22. Prova: `MesasAdmin.css`.

## 6. Edge cases
- Mesa com nome longo: o número continua centralizado entre os dois cantos.
- Clicar no botão não começa o arrastar do cartão (o `stopPropagation` continua no `mousedown`).

## 7. Aprovado sem ressalvas
Os 5 critérios em sim, lint sem erro, suíte e build verdes.

## Resultado da review (2026-12-16)
5 de 5 critérios em sim. Os 3 testes afetados foram vistos falhando antes e passando depois. Fotos do
roteiro conferidas (mapa, editar, remover). `npm run lint` sem erro; `npm test` 431 arquivos e 6072 testes, verde; build limpo.
