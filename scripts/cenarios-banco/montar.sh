#!/bin/sh
# Monta um banco descartável com o mínimo do Supabase, o núcleo anterior às
# migrations e todas as migrations em ordem. Uso: montar.sh <psql-de-conexão> <banco>
#
# Em produção algumas migrations foram aplicadas fora da ordem dos nomes: a
# 20260725 ajusta uma função que só a 20260748 cria, e mais tarde essa função
# muda de assinatura. Por isso a migration que falha fica adiada e é tentada de
# novo depois de cada migration seguinte, até passar, como foi em produção. Ao
# passar vira aviso "aplicada depois de <migration>"; a que nunca passar é erro
# de verdade.
set -e
CONEXAO="$1"; BANCO="$2"
DIR=$(dirname "$0"); RAIZ="$DIR/../.."
$CONEXAO -d postgres -q -c "DROP DATABASE IF EXISTS $BANCO" -c "CREATE DATABASE $BANCO" >/dev/null
Q="$CONEXAO -d $BANCO -q -v ON_ERROR_STOP=0"
$Q -f "$DIR/supabase-minimo.sql" >/dev/null 2>&1
$Q -f "$DIR/nucleo-anterior.sql" >/dev/null 2>&1
ADIADAS=""
for f in "$RAIZ"/supabase/migrations/*.sql; do
  if $Q -f "$f" 2>&1 | grep -q "ERROR"; then ADIADAS="$ADIADAS $f"; continue; fi
  RESTO=""
  for a in $ADIADAS; do
    if $Q -f "$a" 2>&1 | grep -q "ERROR"; then RESTO="$RESTO $a"
    else echo "$(basename "$a"): aplicada depois de $(basename "$f") (fora da ordem dos nomes, como em produção)"; fi
  done
  ADIADAS="$RESTO"
done
for a in $ADIADAS; do
  $Q -f "$a" 2>&1 | grep "ERROR" | sed "s#^#$(basename "$a"): #"
done
