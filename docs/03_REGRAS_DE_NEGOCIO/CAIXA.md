# Regras de Negócio — Caixa

## Objetivo
Controlar o dinheiro da operação: abertura com fundo de troco, movimentações ao longo do turno, sangrias e suprimentos, e fechamento com conferência — garantindo que "dinheiro não admite erro nem ambiguidade".

## Contexto
O Caixa é alimentado automaticamente pelas vendas (decisão 009): cada pagamento em dinheiro entra na sessão de caixa aberta. O fechamento confronta o valor **esperado** (calculado) com o **contado** (informado pelo operador), expondo divergências.

## Regras Gerais
- Trabalha por **sessão de caixa**: abre com **fundo de troco**, recebe movimentos e fecha com conferência.
- **Movimentos:** entradas (vendas em dinheiro), **sangria** (retirada), **suprimento** (reforço de troco), estornos.
- Pagamentos não-dinheiro (cartão/Pix) são registrados para conciliação, mas não alteram o numerário físico do caixa.
- **Valor esperado** = fundo + entradas em dinheiro + suprimentos − sangrias − estornos.
- **Divergência** = contado − esperado (sobra/falta), registrada no fechamento.
- Só pode haver **uma sessão aberta por caixa/operador** por vez.

## Validações
- Abertura exige fundo de troco ≥ 0 e nenhuma sessão aberta para o mesmo caixa. O banco confere e
  grava (função `abrir_caixa`, migration 20270215, TD046): o fundo, a hora de abertura (a do servidor,
  e não a do aparelho) e o caixa aberto entram juntos, e abrir o caixa já aberto é recusado ("O caixa
  já está aberto."). A caixa não grava mais essas chaves direto na configuração: reabrir o caixa, e
  zerar a soma das retiradas sem senha, só fechando antes.
- Sangria não pode exceder o numerário disponível: fundo + vendas em dinheiro da sessão (sem as
  canceladas; o que fica na gaveta é o valor da venda, o troco já saiu) + suprimentos − sangrias,
  desde a abertura do caixa. A janela mostra o valor e não deixa passar dele; o banco confere de novo
  com a mesma conta (função `registrar_movimento_caixa`, migration 20270215, TD044) e recusa com a
  frase da janela e o valor que ele contou ("A gaveta tem R$ 80,00, não dá para retirar mais que
  isso."). A senha do gerente não libera retirada maior que a gaveta. O pagamento de entregador
  também não passa da gaveta. Das vendas, a gaveta conta só as com a hora até agora, com uma folga de
  10 minutos para o relógio do aparelho que vendeu, e de cada venda no máximo o total dela: a venda
  datada no futuro e o pagamento em dinheiro maior que a venda não criam dinheiro na gaveta (ajuste da
  revisão de segurança da rodada 213; na janela e no banco, a mesma conta).
- **Limite de retirada pela soma do caixa aberto** (TD047, rodada 211): o limite do estabelecimento
  (`limite_sangria`, padrão R$ 200,00) vale para a **soma das retiradas sem senha desde a abertura do
  caixa**, e não para cada retirada. A retirada que, somada a elas, passa do limite precisa da senha de
  um gerente ou admin (somar exatamente o limite não precisa). Entram na soma só as retiradas sem quem
  autorizou: a autorizada pela senha não gasta o limite. O suprimento não pede senha e não desconta da
  soma. A retirada da gerência sem senha (gerente ou admin, como o pagamento de entregador) grava
  sempre o próprio nome como quem autorizou, abaixo ou acima do limite, e por isso nunca entra na
  soma: o pagamento de entregador não gasta o limite da caixa (desde a migration 20270214; o feito antes
  dela, no caixa que estava aberto quando ela foi aplicada, ainda conta). Abrir o caixa de novo começa a soma do
  zero; o caixa aberto é a data de abertura que o app grava (data com fuso), e sem ela vale a soma das
  últimas 24 horas. O banco confere e grava (função `registrar_movimento_caixa`, migration 20270214),
  uma retirada por vez no estabelecimento; a janela mostra quanto já saiu sem senha neste caixa e o
  limite.
- Fechamento exige contagem informada; divergência acima do limite tolerado exige justificativa. O
  banco grava o fechamento e fecha o caixa juntos (função `fechar_caixa`, migration 20270215, TD046),
  com quem fechou pelo login e a hora do servidor, e recusa o caixa já fechado ("O caixa já está
  fechado, este fechamento não foi registrado."). Fechamento não nasce sem fechar o caixa. Quando a
  tentativa anterior do mesmo aparelho ficou sem resposta (sem internet ou sem confirmação), a recusa
  diz "O caixa já está fechado. A tentativa anterior pode ter sido registrada, confira em Relatório,
  na aba Fechamentos.", e a lista de fechamentos da tela é relida do banco.
- Abrir, fechar e movimentar dinheiro passam um de cada vez no estabelecimento: a retirada que chega
  no instante do fechamento espera e é recusada com o caixa fechado.

## Permissões
| Ação | admin | gerente | caixa | garcom | cozinha (permissão) |
|------|------|---------|-------|-----------|---------|
| Abrir/fechar a própria sessão | ✓ | ✓ | ✓ | — | — |
| Suprimento, e sangria com a soma sem senha do caixa aberto até o limite | ✓ | ✓ | ✓ | — | — |
| Sangria que, somada às sem senha do caixa aberto, passa do limite | senha na janela | senha na janela | senha na janela | — | — |
| Ver/fechar sessões de terceiros | ✓ | ✓ | — | — | — |

A barra lateral do computador mostra Abrir Caixa, Fechar Caixa e Retirar / Colocar Dinheiro só para
admin, gerente e caixa, os cargos que o banco aceita; os outros (o garçom que chega pela cozinha, por
exemplo) veem só o selo Aberto ou Fechado.

Na janela de retirada, todos digitam a senha de um gerente ou admin quando a retirada, somada às sem
senha do caixa aberto, passa do limite, inclusive o gerente e o admin logados (rodada 208); o banco
grava o dono da senha como quem autorizou. A retirada da gerência sem senha (o pagamento de
entregador, TD045) grava o próprio nome como quem autorizou e não entra na soma.

O limite de retirada, como toda a configuração do estabelecimento (formas de pagamento, taxa de serviço,
categorias, impressão, fichas técnicas), só muda por gerente ou administrador **ativo no cadastro**, e o
banco confere isso na hora de gravar (migration 20270313, TD060). Quem foi rebaixado ou desligado com o
sistema aberto não muda mais nenhum desses ajustes, mesmo que o acesso antigo ainda valha por até uma hora, e por
isso não sobe o limite para depois tirar dinheiro sem a senha. Preço, cardápio e dados fiscais seguem a mesma regra desde
a migration 20270331 (ver Permissões em PDV.md). Financeiro, comandas abertas e delivery ainda dependem do cargo do acesso
antigo (specs/so-gestao-ativa-muda-a-config.md, seção 11). A caixa ativa grava só o endereço da Ponte, que o computador do
caixa atualiza sozinho.

## Exceções
- Fechamento com divergência é permitido **com justificativa** e gera alerta ao gerente e ao Jarvas.
- Reabertura de sessão fechada exige papel gerente e fica registrada.

## Auditoria
- Registrar: operador, abertura/fechamento (valores e horários), cada sangria/suprimento (autor e motivo), divergência e justificativa.

## Eventos Disparados
- `caixa.aberto` / `caixa.fechado`
- `caixa.sangria` / `caixa.suprimento`
- `caixa.divergencia` — disparado quando há sobra/falta no fechamento

## Consome
- `pagamento.aprovado` (dinheiro) → registra entrada · `venda.estornada` → registra reversão.

## Configurações Futuras
- Conferência cega (operador não vê o esperado), múltiplos caixas simultâneos, conciliação automática de cartão/Pix com adquirente.

## Casos de Uso
- Abrir caixa no início do turno com fundo de troco.
- Fazer sangria quando o dinheiro acumula.
- Fechar o caixa conferindo o valor e registrando diferença.

## Critérios de Aceite
- [ ] Sessão abre com fundo e bloqueia segunda sessão simultânea
- [ ] Vendas em dinheiro entram automaticamente na sessão
- [ ] Sangria/suprimento ajustam o valor esperado
- [ ] Fechamento calcula divergência e exige justificativa acima do limite
- [ ] Cor de status segue `02_DESIGN_SYSTEM/CORES.md` (aberto=info, conferido=success, divergência=danger)
