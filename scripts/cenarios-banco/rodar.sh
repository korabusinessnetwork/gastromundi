#!/bin/sh
# Cenários de banco da fase 1 do plano de refatoração, num Postgres local descartável.
#
# Sobe um Postgres 16 numa pasta do usuário `postgres` (nunca o banco de produção),
# monta o banco com o mínimo do Supabase, o núcleo anterior às migrations e todas
# as migrations, e roda os cenários das quatro funções atômicas: salvar_combo,
# importar_nota_fiscal, excluir_unidade_medida e salvar_subproduto. No fim reaplica
# as quatro migrations para conferir que elas aplicam duas vezes sem erro.
#
# Uso (como root, num ambiente com o Postgres 16 instalado):
#   sh scripts/cenarios-banco/rodar.sh
set -e
DIR=$(cd "$(dirname "$0")" && pwd)
RAIZ="$DIR/../.."
PG=/usr/lib/postgresql/16/bin
DADOS=${CENARIOS_PG_DIR:-/var/lib/postgresql/gm-cenarios}
PORTA=${CENARIOS_PG_PORTA:-55432}
BANCO=cenarios

if ! psql -h "$DADOS" -p "$PORTA" -U postgres -Atc "select 1" >/dev/null 2>&1; then
  su postgres -c "rm -rf '$DADOS' && mkdir -p '$DADOS' && $PG/initdb -D '$DADOS/data' -A trust -U postgres >/dev/null && $PG/pg_ctl -D '$DADOS/data' -o \"-p $PORTA -k $DADOS -c listen_addresses=\" -l '$DADOS/log' -w start >/dev/null"
fi
CONEXAO="psql -h $DADOS -p $PORTA -U postgres"

echo "Montando o banco a partir das migrations..."
"$DIR/montar.sh" "$CONEXAO" "$BANCO" 2>&1 | grep -v "NOTICE" | sed 's/^/  aviso da montagem: /' || true
$CONEXAO -d "$BANCO" -q -v ON_ERROR_STOP=1 -f "$DIR/00-base.sql" >/dev/null 2>&1

SAIDA=$(mktemp)
for f in "$DIR"/[1-9][0-9]-*.sql "$DIR"/[1-9][0-9][0-9]-*.sql; do
  $CONEXAO -d "$BANCO" -q -At -v raiz="$RAIZ" -f "$f" >"$SAIDA.parte" 2>&1 || true
  cat "$SAIDA.parte" >>"$SAIDA"
done
# A 20270412 e a 20270413 vêm depois das da main de propósito: nasceram ao mesmo
# tempo, não mexem nas mesmas funções, e o guarda da 20270420 cobra que ela venha
# logo depois da 20270411. A 20270430 fica por último porque a reaplicação da
# 20270420 troca o corpo de delivery_pedido_so_operacao pelo dela. A 20270512
# fica depois da 20261124, da 20270211, da 20270216 e da 20270412, que trazem de
# volta os corpos de antes das funções do estoque que ela troca.
for m in 20261123_salvar_combo_atomico 20261124_importar_nota_fiscal_atomica 20261125_excluir_unidade_medida_atomica 20261126_salvar_subproduto_atomico 20270104_tempo_real_regra_nao_quebra 20270121_vigia_do_banco 20270122_regras_que_nao_chegaram 20270123_tipos_iguais_a_producao 20270124_regras_de_plano_fora 20270125_vendas_antigas_que_faltaram 20270126_vigia_avisa_sentry 20270127_limite_por_origem_no_delivery 20270128_pg_net_so_do_servidor 20270129_excluir_unidade_por_tipo 20270130_feedbacks_triagem_protegida 20270131_feedbacks_texto_travado 20270201_vitrine_respeita_assinatura 20270202_cancelar_lancamentos_da_venda 20270203_cancelar_venda_com_autorizacao 20270204_delivery_revisao_pedido 20270205_delivery_venda_completa 20270206_composicao_do_item_da_venda 20270207_delivery_seguranca_pedido 20270208_seguranca_referencias_e_login 20270209_cancelar_comanda_e_item_com_autorizacao 20270210_sangria_com_autorizacao 20270211_estoque_com_autorizacao 20270212_delivery_venda_com_composicao 20270213_desconto_com_autorizacao 20270214_limite_de_retirada_por_caixa_aberto 20270215_abrir_fechar_caixa_e_gaveta_no_banco 20270216_estoque_de_subproduto_e_mensalidade 20270217_venda_itens_cancelamento_autorizado_por 20270218_jarvas_importacao_de_cardapio 20270219_jarvas_avisos_que_valem 20270220_jarvas_trilha_de_eventos 20270221_jarvas_retrato_do_negocio 20270222_jarvas_portas_do_plano 20270301_chave_pix_do_estabelecimento 20270302_produto_acabou 20270303_pedir_de_novo 20270304_so_admin_ativo_mexe_em_usuarios 20270305_provedor_fiscal 20270306_delivery_baixa_junto_com_a_venda 20270307_combo_no_delivery 20270308_delivery_whatsapp_da_loja 20270310_taxas_dos_meios_de_pagamento 20270311_cozinha_por_rodada 20270312_pedir_a_conta 20270313_so_gestao_ativa_muda_a_config 20270314_super_admin_ativo_no_cadastro 20270320_ids_pelo_banco 20270330_cliente_so_gerencia_exclui 20270331_so_gestao_ativa_muda_cardapio_e_fiscal 20270405_vendas_rls_sem_custo_por_linha 20270411_venda_sem_valor_invalido 20270420_agendar_pedido_do_delivery 20270421_qr_code_na_mesa 20270428_relatorio_vendas_desempate 20270412_estoque_devolve_o_que_saiu 20270413_combo_so_de_escolhas 20270430_retirada_sem_entregador 20270501_pedido_da_mesa 20270502_dias_fechados_e_limite_por_horario 20270425_relatorio_so_quem_tem_a_permissao 20270426_cliente_com_fiado_protegido 20270510_combo_sem_opcao_e_outros_produtos 20270511_grupos_e_historico_pelo_cadastro 20270512_estoque_chave_por_loja_e_importacoes_em_ordem 20270513_comanda_do_delivery_so_pelo_servidor 20270514_quem_cadastrou_o_produto 20270521_transferir_itens_com_autorizacao 20270522_ficha_tecnica_na_cozinha_sem_custo 20270530_nfce_caixa_le_cadastro_fiscal; do
  if $CONEXAO -d "$BANCO" -q -v ON_ERROR_STOP=1 -f "$RAIZ/supabase/migrations/$m.sql" >/dev/null 2>&1; then
    echo "NOTICE:  ok: a migration $m aplica de novo sem erro" >>"$SAIDA"
  else
    echo "FALHOU: a migration $m não aplica duas vezes" >>"$SAIDA"
  fi
done

grep -E "NOTICE:  ok:|FALHOU|ERROR" "$SAIDA" | sed 's/^psql:[^ ]* //; s/^NOTICE:  //'
OK=$(grep -c "NOTICE:  ok:" "$SAIDA" || true)
FALHAS=$(grep -cE "FALHOU|ERROR" "$SAIDA" || true)
rm -f "$SAIDA" "$SAIDA.parte"
echo ""
echo "$OK conferências passaram, $FALHAS falharam."
[ "$FALHAS" -eq 0 ]
