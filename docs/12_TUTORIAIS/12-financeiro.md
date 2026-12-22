# Financeiro

O Financeiro mostra o dinheiro do negócio ao longo do tempo: o que entrou, o que saiu, as contas a pagar e a receber, as contas vencidas e o lucro do período. As vendas do caixa entram aqui sozinhas. As despesas, como aluguel e salários, você lança à mão.

**Quem usa:** dono (cargo "Administrador") e "Gerente". "Caixa", "Garçom" e cozinha não usam.
**Onde fica:** no computador, menu lateral "Gestão" → cartão "Financeiro" (endereço /app/financeiro). No celular, Palm → aba "Mais" → "Financeiro" (só resumo).
**Computador ou celular:** a tela completa (lançar, dar baixa, filtrar, lucro) é no computador. No celular existe só um resumo para consultar, sem lançar nem dar baixa.

Atenção: o Financeiro faz parte dos planos "Alto" e "Avançado". Em plano menor, a tela mostra "Financeiro não está no seu plano atual" e pede para falar com o suporte do Kora.

## Abrir o Financeiro no computador

**Para quem:** Administrador e Gerente.
**Onde:** menu lateral "Gestão".

1. No menu lateral, clique em "Gestão".
2. Na grade de cartões, clique em "Financeiro" (descrição "Fluxo de caixa, contas e lucro").
3. A tela abre com o título "Financeiro" e o subtítulo "Lançamentos, contas e fluxo de caixa".
4. Ela já abre mostrando o mês atual ("Este mês").

Outro caminho: quando o Jarvas avisa "1 conta vencida" ou "N contas vencidas", o botão "Ver financeiro" leva direto para esta tela.

**Se der errado:**
- "Não foi possível carregar o financeiro. Os valores desta tela não estão disponíveis agora." Os números NÃO são zero, a leitura falhou. Confira a internet e clique em "Tentar de novo".
- "Financeiro não está no seu plano atual": o plano do estabelecimento não inclui o Financeiro. Fale com o suporte do Kora.

**Atenção:** o menu "Gestão" só aparece para quem tem a permissão "Configurações", que por padrão é só do Administrador. O Gerente tem acesso ao Financeiro, mas no computador não tem um botão no menu para chegar nele. Hoje o Gerente entra pelo botão "Ver financeiro" de um aviso do Jarvas (quando o plano tem o Jarvas), digitando o endereço /app/financeiro no navegador, ou usa o resumo no celular.

## Escolher o período

**Para quem:** Administrador e Gerente.
**Onde:** Financeiro, logo abaixo do título.

1. Clique num dos atalhos: "Este mês", "Mês passado", "7 dias", "30 dias" ou "Este ano". O atalho escolhido fica destacado.
2. Para um intervalo exato, use os campos "De" e "Até" e escolha as datas no calendário.
3. Os cartões do resumo e a lista de lançamentos mudam na hora para o período escolhido.

Dica: se você escolher um "De" depois do "Até", o sistema puxa a outra data junto. Não tem como montar um período ao contrário.

**Atenção:** o período filtra pela data de "Competência" do lançamento (o dia a que ele pertence), não pela data de vencimento.

## Entender os cartões do resumo

**Para quem:** Administrador e Gerente.
**Onde:** Financeiro, os cartões coloridos no topo.

1. "Entradas realizadas": dinheiro que já entrou no período (vendas pagas e receitas marcadas como "Recebido").
2. "Saídas realizadas": dinheiro que já saiu no período (despesas marcadas como "Pago").
3. "Saldo": entradas realizadas menos saídas realizadas. Fica verde se positivo, vermelho se negativo.
4. "Previsto (a receber / a pagar)": o que ainda está em aberto no período. O primeiro valor é o que falta receber, o segundo é o que falta pagar. Conta vencida também entra aqui, porque ainda não foi paga.
5. O quinto cartão é o lucro. Veja o tutorial "Ver o lucro do período".

**Atenção:** lançamento cancelado (de venda cancelada) não entra em nenhum cartão.

## Lançar uma despesa a pagar (conta a pagar)

**Para quem:** Administrador e Gerente.
**Onde:** Financeiro → botão "Novo lançamento".

Use quando chega um boleto ou uma conta que ainda vai vencer, por exemplo o aluguel do mês que vem.

1. Clique em "Novo lançamento". Abre a janela "Novo Lançamento".
2. Deixe marcado "Despesa" (já vem marcado).
3. Em "Categoria", escolha: aluguel, insumos, salarios ou outros.
4. Em "Descrição (opcional)", escreva algo que ajude a lembrar, por exemplo "Aluguel dezembro" ou o nome do fornecedor.
5. Em "Valor (R$)", digite o valor. Use ponto ou vírgula para os centavos.
6. Em "Competência", escolha o dia a que a conta pertence. Já vem com a data de hoje.
7. Em "Vencimento", escolha o dia em que a conta vence. Para conta a pagar, este campo é obrigatório.
8. Em "Status", deixe "Previsto".
9. Clique em "Salvar Lançamento".
10. A conta aparece na lista com o status "Previsto" e o botão "Baixar".

**Se der errado:**
- "Informe um valor maior que zero.": o valor está vazio ou zerado.
- "Informe a competência.": a data de competência ficou em branco.
- "Informe o vencimento para contas previstas.": conta "Previsto" precisa de vencimento.
- "Lançamento salvo para (data), fora do período que está na tela.": ele foi salvo, sim. Só não aparece porque a competência está fora do período escolhido. Troque o período para ver. Não lance de novo, senão a conta fica duplicada.
- Para desistir, clique em "Cancelar" ou fora da janela.

**Atenção:** as categorias são só estas quatro (aluguel, insumos, salarios, outros). Não dá para criar categoria nova. Não existe campo de fornecedor no lançamento, coloque o nome na descrição.

## Lançar uma despesa que já foi paga

**Para quem:** Administrador e Gerente.
**Onde:** Financeiro → "Novo lançamento".

Use para registrar um gasto que já saiu do caixa, por exemplo uma compra de insumos paga hoje.

1. Clique em "Novo lançamento".
2. Deixe "Despesa" marcado.
3. Escolha a "Categoria", preencha a "Descrição (opcional)" e o "Valor (R$)".
4. Confira a "Competência" (dia do gasto).
5. Em "Status", escolha "Pago". Com "Pago", o "Vencimento" pode ficar em branco.
6. Clique em "Salvar Lançamento".
7. O valor entra direto em "Saídas realizadas".

## Lançar uma receita ou conta a receber

**Para quem:** Administrador e Gerente.
**Onde:** Financeiro → "Novo lançamento".

Use para dinheiro que não veio pelo caixa, por exemplo um evento fechado pago à parte, ou um valor que alguém vai te pagar mais para frente.

1. Clique em "Novo lançamento".
2. Clique em "Receita".
3. Escolha a "Categoria" (as mesmas quatro opções; para receita, use "outros").
4. Preencha "Descrição (opcional)" e "Valor (R$)".
5. Em "Status":
   - "Recebido" se o dinheiro já entrou. O "Vencimento" pode ficar em branco.
   - "Previsto" se ainda vai receber. Aí o "Vencimento" é obrigatório.
6. Clique em "Salvar Lançamento".

**Atenção:** as vendas do caixa NÃO precisam ser lançadas aqui. Elas entram sozinhas. Lançar de novo duplica a receita.

## Filtrar a lista de lançamentos

**Para quem:** Administrador e Gerente.
**Onde:** Financeiro, acima da tabela.

1. No primeiro filtro, escolha "Todos os tipos", "Receita" ou "Despesa".
2. No segundo filtro, escolha "Todos os status", "Previsto", "Pago", "Recebido" ou "Vencido".
3. A tabela mostra as colunas "Competência", "Tipo", "Categoria", "Descrição", "Valor" e "Status", do mais recente para o mais antigo.
4. Os filtros valem junto com o período escolhido no topo.

Exemplo: para ver só as contas a pagar em aberto, escolha "Despesa" e "Previsto".

**Se der errado:**
- "Nenhum lançamento no período.": não há nada nesse período com esses filtros. Tente outro período ou "Todos os status".
- "Não foi possível carregar os lançamentos.": a leitura falhou, a lista não está vazia de verdade. Use "Tentar de novo" no topo.

**Atenção:** a data na coluna "Competência" aparece no formato ano-mês-dia (ex.: 2026-12-22). Lançamentos de vendas canceladas aparecem com o status escrito "cancelado" quando o filtro está em "Todos os status", e não existe opção de filtro para eles.

## Marcar uma conta como paga ou recebida (dar baixa)

**Para quem:** Administrador e Gerente.
**Onde:** Financeiro, na lista, botão "Baixar" na linha da conta.

1. Ache a conta na lista. Use o filtro "Previsto" ou "Vencido" para achar rápido.
2. Na linha da conta, clique em "Baixar".
3. Pronto. Despesa vira "Pago", receita vira "Recebido". O valor sai do "Previsto" e entra em "Saídas realizadas" ou "Entradas realizadas".
4. O sistema guarda quem deu baixa e quando.

O botão "Baixar" aparece em contas "Previsto" e também em contas "Vencido".

**Se der errado:** "Não foi possível baixar a conta. Tente de novo." Confira a internet e clique em "Baixar" de novo.

**Atenção:** o "Baixar" não pede confirmação e não pergunta a data do pagamento. A baixa fica com a data e a hora do clique. Também não existe botão para desfazer a baixa, nem para editar ou excluir um lançamento. Clique com cuidado.

## Acompanhar as contas vencidas

**Para quem:** Administrador e Gerente.
**Onde:** Financeiro (computador), alerta do Jarvas, resumo no celular.

1. Toda vez que a tela do Financeiro abre, o sistema confere as contas "Previsto" cujo vencimento já passou e troca o status delas para "Vencido".
2. Conta que vence hoje ainda NÃO é vencida. Só vira vencida no dia seguinte.
3. Para ver todas, escolha um período grande (ex.: "Este ano") e o filtro "Vencido".
4. Pague ou receba e clique em "Baixar" na linha.
5. Se o Jarvas estiver ligado, ele mostra o aviso "1 conta vencida" ou "N contas vencidas", com o total a pagar e a receber, e o botão "Ver financeiro".

**Atenção:** a lista e os cartões do computador mostram só o que tem competência dentro do período escolhido. Uma conta do mês passado que venceu não aparece em "Este mês". No celular, o cartão "Vencidos" mostra todas, de qualquer período. O aviso do Jarvas depende de um plano com o Jarvas ("Completo" ou "Avançado") e só aparece para Administrador e Gerente com a permissão "Jarvas, o assistente".

## Ver o lucro do período

**Para quem:** Administrador e Gerente.
**Onde:** Financeiro, quinto cartão do resumo.

1. Escolha o período.
2. Olhe o cartão de lucro. A conta é: vendas do período, menos o custo dos produtos vendidos (pela "Ficha Técnica"), menos as despesas já pagas.
3. O nome do cartão diz como está a conta:
   - "Lucro (vendas − custo das fichas − saídas pagas)": todos os itens vendidos têm ficha técnica.
   - "Lucro (parcial, N itens vendidos sem ficha técnica)": alguns produtos vendidos não têm ficha, então o custo deles ficou de fora e o lucro real é menor que o mostrado.
   - "Lucro (o custo dos produtos não carregou)" sem valor: o custo não carregou. Clique em "Tentar de novo" no aviso "O custo dos produtos não carregou, então o lucro não pode ser calculado agora."
4. Para o lucro ficar certo, cadastre a ficha técnica dos produtos em "Gestão" → "Ficha Técnica".

**Atenção:** o sistema carrega só as vendas dos últimos 90 dias. Em períodos maiores (ex.: "Este ano"), o lucro conta só as vendas desses 90 dias, mas desconta todas as despesas pagas do período, então pode aparecer bem menor que o real, até negativo. Use o lucro em períodos de até 90 dias. Vendas canceladas ficam fora.

## Entender as receitas que entram sozinhas pelas vendas

**Para quem:** Administrador e Gerente (para conferir). O Caixa gera essas receitas sem perceber, ao fechar a conta.

1. Cada pagamento recebido no caixa (dinheiro, crédito, débito, Pix ou outro meio) vira uma receita "Recebido", categoria "vendas", com a descrição "Venda, comanda N".
2. A venda do delivery também entra sozinha.
3. A data é o dia local do estabelecimento. Venda das 21h30 fica no dia certo.
4. Sem internet, a receita fica guardada no aparelho e é enviada quando a internet volta.
5. Se a venda for cancelada, a receita dela passa para "cancelado" e sai dos cartões.

**Atenção:** a venda nunca é travada pelo Financeiro. Se a gravação da receita falhar por outro motivo que não seja internet, a venda fica registrada e a receita pode faltar no Financeiro.

## Receber o fiado de um cliente

**Para quem:** Administrador e Gerente.
**Onde:** menu lateral "Clientes" → abrir o cliente.

O fiado é uma conta a receber ligada ao cliente. Ele aparece no Financeiro como receita "Previsto", com a descrição "Fiado, comanda N" e vencimento 30 dias depois da venda.

1. Vá em "Clientes" e abra o cliente.
2. Veja o quadro "Saldo de fiado". Mostra "(nome) deve R$ ..." ou "Sem pendências".
3. Em "Contas em aberto", cada fiado aparece com o valor e "Venc." (data). Os atrasados mostram "Vencido".
4. Quando o cliente pagar, clique em "Registrar pagamento" na conta.
5. Clique em "Confirmar" (ou "Cancelar" para desistir).
6. A conta vira "Recebido" também no Financeiro.

Também dá para dar baixa no próprio Financeiro, com o botão "Baixar" na linha do fiado.

**Se der errado:** "Não foi possível registrar o pagamento agora." Tente de novo.

**Atenção:** hoje não existe um meio de pagamento "Fiado" pronto em "Configurações" → "Meios de Pagamento". Um meio criado com o nome "Fiado" nas Configurações não é reconhecido como fiado pelo sistema (vira uma venda paga comum). Então, na prática, o fiado ainda não nasce pelo caixa. Não existe mensalidade de cliente no sistema.

## Ver o resumo do Financeiro no celular

**Para quem:** Administrador e Gerente.
**Onde:** Palm (/palm) → aba "Mais" → "Financeiro".

1. No Palm, toque na aba "Mais" lá embaixo.
2. Toque no cartão "Financeiro" ("Contas e fluxo de caixa").
3. Escolha o período no topo: "Hoje", "Semana" (últimos 7 dias) ou "Mês".
4. Veja os cartões "A receber", "A pagar" e "Saldo" (contas ainda em aberto do período).
5. Veja o cartão "Vencidos": mostra quantas contas e o total, ou "Nada vencido".
6. Em "Próximos lançamentos" aparecem até 5 contas que vencem primeiro. Despesa aparece com sinal de menos.
7. Para voltar, toque na seta no canto.

**Se der errado:** "Não foi possível carregar o financeiro agora." Confira a internet e abra de novo.

**Atenção:** é só para consulta. No celular não dá para lançar nem dar baixa ("Versão completa no computador"). O "Saldo" do celular é o saldo do que está em aberto (a receber menos a pagar), diferente do "Saldo" do computador, que é o do dinheiro que já entrou e saiu.

## Dar ou tirar o acesso ao Financeiro de um funcionário

**Para quem:** Administrador.
**Onde:** menu lateral "Configurações" → aba "Usuários".

1. Em "Configurações", abra "Usuários".
2. Em "Permissões por cargo", a linha "Financeiro" mostra quais cargos acessam. Por padrão: Gerente e Administrador.
3. Para mudar para uma pessoa só, abra o cadastro do funcionário e ajuste a permissão "Financeiro".
4. Salve.

**Atenção:** o banco de dados só libera os números do Financeiro para os cargos Gerente e Administrador. Se você der a permissão "Financeiro" para alguém do cargo Caixa ou Garçom, a tela abre mas mostra "Não foi possível carregar o financeiro". Para essa pessoa ver o Financeiro, mude o cargo dela para Gerente. Tirar a permissão de um Gerente funciona normalmente.

## Perguntas comuns

- **Preciso lançar as vendas do dia no Financeiro?** Não. Cada pagamento recebido no caixa entra sozinho como receita "Recebido".
- **Lancei uma conta e ela sumiu. Salvou?** Provavelmente sim. Se aparecer "Lançamento salvo para (data), fora do período que está na tela", troque o período no topo para ver. Não lance de novo.
- **Lancei errado. Como edito ou apago?** Hoje não tem como editar nem excluir um lançamento pela tela. Anote e fale com o suporte.
- **Cliquei em "Baixar" sem querer. Dá para voltar?** Não existe botão de desfazer. Fale com o suporte.
- **Por que o "Vencimento" é obrigatório?** Conta "Previsto" precisa de vencimento para o sistema saber quando ela atrasa. Se já pagou, escolha "Pago" e o vencimento fica opcional.
- **Qual a diferença entre "Competência" e "Vencimento"?** Competência é o dia (ou mês) a que a conta pertence, e é por ela que o período filtra. Vencimento é o dia limite para pagar.
- **Posso criar a categoria "Gás" ou "Energia"?** Não. As categorias são fixas: aluguel, insumos, salarios e outros. Use "outros" e escreva o detalhe na descrição.
- **Dá para ligar a despesa a um fornecedor?** Não. Os fornecedores ficam em "Gestão" → "Fornecedores", mas não se ligam ao lançamento. Escreva o nome do fornecedor na descrição. As compras de "Gestão" → "Compras" também não viram despesa sozinhas.
- **Por que o lucro está tão baixo ou negativo em "Este ano"?** O sistema só carrega as vendas dos últimos 90 dias, mas desconta todas as despesas pagas do ano. Olhe o lucro em "Este mês", "Mês passado" ou "30 dias".
- **O que quer dizer "Lucro (parcial, ...)"?** Alguns produtos vendidos não têm ficha técnica, então o custo deles não entrou. Cadastre em "Gestão" → "Ficha Técnica".
- **Quando uma conta vira "Vencido"?** No dia seguinte ao vencimento, quando alguém abre o Financeiro no computador. Conta que vence hoje ainda não é vencida.
- **Sou gerente e não acho o Financeiro no menu. E agora?** O menu "Gestão" é só de quem tem "Configurações". Digite /app/financeiro depois do endereço do sistema, use o botão "Ver financeiro" do Jarvas, ou veja o resumo no celular em "Mais" → "Financeiro".
- **O caixa pode ver o Financeiro?** Não. O cargo Caixa só grava as receitas das vendas, sem ver os números.
- **Cancelei uma venda. O Financeiro ajusta?** Sim. A receita daquela venda vira "cancelado" e sai dos cartões.
- **Como anoto um fiado?** O fiado fica na ficha do cliente em "Clientes", e o pagamento se registra com "Registrar pagamento". Hoje o meio de pagamento "Fiado" não vem pronto no caixa, então fale com o suporte para usar fiado.
