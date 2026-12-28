/**
 * Guia das telas e tarefas principais do sistema, igual para todo
 * estabelecimento e sem marca (white-label, decisão 017).
 *
 * Rodada 217: saiu de conversaJarvas.ts para cá, no padrão do pacoteKora.js
 * (JavaScript puro, sem nada de Deno nem de navegador), para a tela e a IA
 * lerem o MESMO texto. A função de borda importa por
 * `../_shared/guiaDoSistema.js` (via conversaJarvas.ts) e o app importa daqui
 * para responder as perguntas prontas de "Como usar" sem chamar a IA.
 *
 * O teste src/features/jarvas/regras/guiaDoSistema.test.js confere o hash do
 * texto montado em GUIA_DO_SISTEMA. Mudar uma linha aqui muda o pedido à IA e
 * pede a avaliação de novo (scripts/jarvas-avaliacao.mjs) antes de publicar a
 * função de borda. Rodada 280 (TD068): mudaram os itens "relatorios",
 * "usuarios" e "gestao", para o que a tela passou a fazer. Rodada 312: o item
 * "relatorios" diz que a senha do cadeado é de quem tem a permissão.
 *
 * Cada nome entre aspas é o rótulo como aparece no app (computador e
 * celular), e o teste de conversaJarvas confere que ele existe no código das
 * telas: quem renomear um botão quebra o teste e atualiza o guia. Curto de
 * propósito, porque vai em toda pergunta paga.
 */

export const TITULO_DO_GUIA = "GUIA DAS TELAS";

export const ABERTURA_DO_GUIA = `No computador, o menu fica na lateral esquerda e os botões do caixa no pé dele. No celular, as abas ficam embaixo: "Pedido", "Comandas", "Painel" e "Mais". Uma função pode não aparecer por causa do cargo ou do plano.`;

/** Um item por tarefa, com o id que o catálogo de perguntas prontas usa. */
export const ITENS_DO_GUIA = Object.freeze([
  Object.freeze({ id: "abrir_caixa", texto: `Abrir o caixa (só no computador): botão "Abrir Caixa", informar o "Fundo de Caixa (R$)" (0 se não houver) e confirmar.` }),
  Object.freeze({ id: "fechar_caixa", texto: `Fechar o caixa: botão "Fechar Caixa", travado enquanto houver comanda aberta. Conferir cada forma de pagamento na coluna "Conferido", justificar a diferença se houver e clicar em "Confirmar Fechamento".` }),
  Object.freeze({ id: "retirada", texto: `Retirada (sangria) ou reforço de troco (suprimento): botão "Retirar / Colocar Dinheiro", escolher "Retirar" ou "Colocar", valor e motivo. Acima do limite, pede a senha de um gerente ou admin.` }),
  Object.freeze({ id: "vender", texto: `Vender: menu "Frente de Caixa", "Nova comanda", tocar nos produtos e "Lançar pedido". Para cobrar, "Finalizar comanda", escolher a forma de pagamento e "Receber". No celular, abas "Pedido" e "Comandas".` }),
  Object.freeze({ id: "cancelar_item", texto: `Cancelar item lançado: ícone de lixeira ao lado do item, com motivo e senha do administrador ou gerente.` }),
  Object.freeze({ id: "cancelar_comanda", texto: `Cancelar comanda: botão "Cancelar comanda", com motivo e, se já houver item lançado, a senha do administrador ou gerente.` }),
  Object.freeze({ id: "cancelar_venda", texto: `Cancelar venda paga: "Comandas fechadas" (abaixo de "Frente de Caixa"), abrir a venda e "Cancelar venda", com motivo e senha de gerente ou admin.` }),
  Object.freeze({ id: "desconto", texto: `Desconto: na cobrança, "Desconto / Acréscimo", escolher "Desconto", "Percentual (%)" ou "Valor Fixo (R$)", o valor e a senha de gerente ou admin, e "Aplicar". Todo desconto pede senha.` }),
  Object.freeze({ id: "estoque", texto: `Estoque e contagem: menu "Estoque", "Registrar entrada (pede senha)" com a senha de gerente ou admin, e então "+ Adicionar" na linha do produto ou corrigir o saldo contado com os botões de mais e menos. O mínimo que gera aviso fica no campo "mín:".` }),
  Object.freeze({ id: "produtos", texto: `Produtos: menu "Cadastro Produtos", abas "Produtos", "Subprodutos" e "Combos". "+ Novo Produto" cria, "Editar" e "Excluir" ficam na linha, a chave "À venda" ou "Desabilitado" tira do caixa sem apagar, e o botão "Categorias" organiza. No celular, "Mais" e "Cardápio".` }),
  Object.freeze({ id: "relatorios", texto: `Relatórios: menu "Relatório", abas "Vendas", "Delivery", "Desempenho", "Cancelamentos", "Fechamentos", "Histórico de ações" e "Acessos", no período "Hoje", "7 dias", "30 dias", "Tudo" ou "Período". Sem a permissão, a senha de um gerente ou admin que a tem abre só aquela visita.` }),
  Object.freeze({ id: "usuarios", texto: `Usuários e permissões, só do administrador: menu "Configurações", aba "Usuários", com "+ Novo Usuário" (nome, login, cargo e senha), "Editar" e "Excluir". "Permissões por cargo" diz o que cada cargo acessa, e "Acesso deste funcionário", no cadastro, abre exceções.` }),
  Object.freeze({ id: "assinatura", texto: `Assinatura: menu "Configurações", aba "Minha assinatura", com plano, pagamentos e "Adicionar dias de uso".` }),
  Object.freeze({ id: "delivery", texto: `Delivery: menu "Delivery", abas "Pedidos", "Fechamento", "Cardápio", "Complementos", "Entregadores" e "Entrega e taxas".` }),
  Object.freeze({ id: "gestao", texto: `Menu "Gestão": o Gerente vê "Financeiro", "Notas Emitidas" e "Manuais"; "Ficha Técnica", "Fornecedores", "Compras", "Impostos", "Notas de Entrada" e "Configuração Fiscal" pedem a permissão Configurações.` }),
  Object.freeze({ id: "painel", texto: `Resumo do dia no menu "Painel"; clientes no menu "Clientes".` }),
  Object.freeze({ id: "jarvas", texto: `Jarvas: botão redondo no canto de baixo da tela; a gerência pergunta na aba "Perguntar ao Jarvas".` }),
]);

/** O guia inteiro, como vai nas instruções da IA. */
export const GUIA_DO_SISTEMA = [TITULO_DO_GUIA, ABERTURA_DO_GUIA, ...ITENS_DO_GUIA.map((item) => `- ${item.texto}`)].join("\n");
