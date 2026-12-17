# Administrativo, erro de salvar ou excluir dentro da janela

## 1. Escopo
Nas abas Fichas técnicas, Fornecedores e Compras do Administrativo, a recusa do banco ao salvar ou
excluir aparece dentro da própria janela aberta. No "Cadastrar fornecedor" da nota manual, a recusa
aparece na janela em vez de ela ficar aberta sem dizer nada.

## 2. Fora de escopo
- Trocar o jeito de gravar os cadastros administrativos (continua um jsonb por chave em `config`).
- O aviso de falha de carga no topo da página: continua lá, com "Recarregar".

## 3. Origem e decisões que este item honra
- Item 6 da varredura de 2026-12-16; pedido do dono em 2026-12-17: "Faça o próximo".
- A mensagem ia para o topo da página, atrás do fundo escuro da janela (`.admin__modal-overlay`), e a
  aba só deixava de fechar a janela: para quem usa, o botão voltava ao normal e nada acontecia.
- Mesmo padrão das correções anteriores desta leva: o erro fica onde a pessoa está olhando.
  Entrevista pulada: a varredura define o comportamento.

## 4. Arquivos afetados
- `src/features/admin/desktop/AdminView.jsx`, `ModalBase.jsx`, `DeleteConfirm.jsx`, `AdminView.css`
- `src/features/admin/desktop/FornecedoresTab.jsx`, `ComprasTab.jsx`, `FichasTecnicasTab.jsx`
- `src/features/estoque/hooks/useNotasFiscais.js`, `src/features/estoque/desktop/notasFiscais/NotaManual.jsx`
- Testes: `AdminView.test.jsx` (ajustados), `useNotasFiscais.fornecedor.test.jsx` (novo)

## 5. Critérios de aceite
1. Salvar recusado mostra "Não deu para salvar..." dentro da janela, que continua aberta com o que foi
   digitado. Prova: teste "gravação recusada avisa".
2. Excluir recusado mostra "Não deu para excluir. Nada foi apagado, tente de novo." dentro da
   confirmação. Prova: teste "exclusão recusada avisa".
3. Com a carga falhando, salvar mostra o aviso na janela e o topo da página continua com "Recarregar".
   Prova: teste "com a leitura falhando".
4. "Cadastrar fornecedor" da nota manual mostra a recusa na janela. Prova: teste "recusa do banco
   aparece na janela".
5. Abrir outra janela não mostra o erro anterior. Prova: efeitos por `form?.id` e `deleteId` nas três
   abas (revisão de código).

## 6. Edge cases
- `onAddFornecedor` sem retorno conta como sucesso, como antes.

## 7. Aprovado sem ressalvas
Os 5 critérios em sim, lint sem erro, suíte e build verdes.

## Resultado da review (2026-12-17)
5 de 5 critérios em sim. Os testes 1 a 4 foram vistos falhando antes (os três de `AdminView` exigindo o
aviso dentro da janela, e o da nota manual) e passando depois.
