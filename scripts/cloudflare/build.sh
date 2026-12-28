#!/bin/sh
# Build do Kora PDV para a Cloudflare (Workers com arquivos estáticos).
# É o "Build command" do projeto no painel da Cloudflare:
#   sh scripts/cloudflare/build.sh
# Passo a passo completo em docs/01_ARQUITETURA/hospedagem-cloudflare.md.
set -eu

# A versão que amarra o erro do Sentry ao build. Na Vercel ela vem da variável
# do painel; aqui, se ninguém definir, usa o commit que a Cloudflare está
# publicando (variável padrão do Workers Builds).
if [ -z "${VITE_APP_VERSION:-}" ] && [ -n "${WORKERS_CI_COMMIT_SHA:-}" ]; then
  VITE_APP_VERSION="$WORKERS_CI_COMMIT_SHA"
  export VITE_APP_VERSION
fi

npm run build
node scripts/cloudflare/gerar-cabecalhos.mjs
