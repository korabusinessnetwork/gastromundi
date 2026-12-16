#!/bin/bash
# SessionStart hook — instala dependências para testes/build funcionarem
# no Claude Code na web. Síncrono (garante deps antes da sessão começar).
set -euo pipefail

# Só roda em ambiente remoto (Claude Code na web); local o dev já tem node_modules.
if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-.}"

# `npm ci` instala exatamente o que está no package-lock.json e não reescreve o
# arquivo. Com `npm install`, a versão do npm do container reescrevia o lock a
# cada sessão (milhares de linhas de diferença sem nenhuma dependência mudar).
npm ci --no-audit --no-fund
