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
- Abertura exige fundo de troco ≥ 0 e nenhuma sessão aberta para o mesmo caixa.
- Sangria não pode exceder o numerário disponível.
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
- Fechamento exige contagem informada; divergência acima do limite tolerado exige justificativa.

## Permissões
| Ação | admin | gerente | caixa | garcom | cozinha (permissão) |
|------|------|---------|-------|-----------|---------|
| Abrir/fechar a própria sessão | ✓ | ✓ | ✓ | — | — |
| Suprimento, e sangria com a soma sem senha do caixa aberto até o limite | ✓ | ✓ | ✓ | — | — |
| Sangria que, somada às sem senha do caixa aberto, passa do limite | senha na janela | senha na janela | senha na janela | — | — |
| Ver/fechar sessões de terceiros | ✓ | ✓ | — | — | — |

Na janela de retirada, todos digitam a senha de um gerente ou admin quando a retirada, somada às sem
senha do caixa aberto, passa do limite, inclusive o gerente e o admin logados (rodada 208); o banco
grava o dono da senha como quem autorizou. A retirada da gerência sem senha (o pagamento de
entregador, TD045) grava o próprio nome como quem autorizou e não entra na soma.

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
