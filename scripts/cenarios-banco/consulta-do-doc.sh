#!/bin/sh
# Imprime o primeiro bloco ```sql que vem depois de um título num arquivo Markdown.
# Os cenários usam para rodar a consulta exatamente como está no documento, e não
# uma cópia que pode divergir dele. Sem o título ou sem o bloco, não imprime nada.
#
# Uso: sh consulta-do-doc.sh <arquivo.md> "<começo da linha do título>"
CERCA='```'
awk -v titulo="$2" -v cerca="$CERCA" '
  index($0, titulo) == 1 { achou = 1 }
  achou && !dentro && $0 == cerca "sql" { dentro = 1; next }
  dentro && index($0, cerca) == 1 { exit }
  dentro { print }
' "$1"
