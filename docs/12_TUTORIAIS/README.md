# Tutoriais do sistema

Guia de uso de cada área, escrito em 22/12/2026 a partir do código da `main` (commit 9b17f038), para dono de restaurante e funcionário. Cada arquivo é uma área; cada seção `##` é um tutorial passo a passo; o fim de cada arquivo tem as perguntas comuns.

| Arquivo | Área |
| --- | --- |
| 01-entrar-e-navegar.md | Entrar no sistema, usuários, papéis e navegação |
| 02-pdv-vender.md | Frente de caixa no computador: vender |
| 03-pdv-cancelar-e-autorizar.md | Frente de caixa: cancelar, corrigir e autorizar |
| 04-comandas-e-mesas.md | Comandas e mesas |
| 05-caixa.md | Caixa (abrir, movimentar e fechar) |
| 06-cardapio-e-produtos.md | Cardápio e produtos (cadastro) |
| 07-delivery-gestao.md | Delivery, lado do estabelecimento |
| 08-cardapio-online-cliente.md | Cardápio online, lado do cliente final |
| 09-cozinha-e-impressao.md | Cozinha e impressão |
| 10-nota-fiscal.md | Nota fiscal (NFC-e) |
| 11-estoque.md | Estoque |
| 12-financeiro.md | Financeiro |
| 13-painel-e-relatorios.md | Painel inicial e relatórios |
| 14-clientes-avaliacoes-registro.md | Clientes, avaliações e registro de atividades |
| 15-configuracoes-e-equipe.md | Configurações e equipe |
| 16-celular.md | O sistema no celular (garçom e gerente) |
| 17-importar-cardapio-e-dados.md | Importar cardápio e dados |
| 18-jarvas.md | Jarvas, o assistente |
| 19-conta-e-assinatura.md | Criar conta, plano e assinatura |

O Console da Kora (uso interno) tem guia próprio, fora deste repositório público.

## Regras de escrita

- Os rótulos entre aspas são os textos como aparecem na tela. Quem renomear um botão atualiza o tutorial.
- Onde algo ainda não funciona ou depende de cargo, plano ou configuração, o tutorial diz isso numa linha "Atenção:". Nada de prometer função que o código não faz.
- Sem travessão e sem emoji (o teste `guiaDeUso.test.js` cobra).

## O Jarvas usa estes tutoriais

Os tutoriais viram a base `supabase/functions/_shared/tutoriaisDoSistema.ts`, sem a marca (white-label). Em cada pergunta, `guiaDeUso.ts` escolhe por palavras até três trechos que combinam com ela e manda no bloco `<guia_de_uso>`, junto com o guia curto das telas. Sem chamada de IA a mais e sem leitura do banco.

Depois de mudar qualquer tutorial, regere a base (o teste falha se ela ficar velha):

```
node scripts/tutoriais/gerar-base-do-jarvas.mjs
```

E publique a função de novo: `supabase functions deploy jarvas-assistente --no-verify-jwt`.

## PDFs

Um PDF por área, gerado com reportlab (Python):

```
python3 scripts/tutoriais/gerar-pdf.py docs/12_TUTORIAIS saida-pdf "Dezembro de 2026"
```
