export const meta = {
  name: 'seguranca-de-rodada',
  description: 'Revisão de segurança de uma rodada do método paralelo do GastroMundi: três focos (skills security-review e security-audit, burla, app) com um verificador adversarial por foco, contra uma base explícita',
  whenToUse: 'Para revisar a segurança de uma rodada já construída, ou refazer a revisão de segurança que não rodou (decisão 052 de memory/decisions.md)',
  phases: [
    { title: 'Segurança', detail: 'três revisores de segurança' },
    { title: 'Verificar', detail: 'um verificador adversarial por revisor' },
  ],
}

// Argumentos:
//   rodada      número da rodada
//   base        commit de onde a rodada nasceu (o diff revisado é base..commit)
//   commit      commit final da rodada
//   spec        caminho do spec da rodada
//   resumo      o que a rodada faz, com as decisões do dono
//   restricoes  restrições da sessão, ou ""
const A = args || {}
const RODADA = String(A.rodada || '')
if (!RODADA || !A.base || !A.commit || !A.spec || !A.resumo) {
  return { erro: 'faltam argumentos: rodada, base, commit, spec e resumo são obrigatórios' }
}
const n = Number(RODADA) || 0
const PORTA = 58000 + (n % 100) * 10

const FINDINGS = {
  type: 'object',
  properties: {
    findings: { type: 'array', items: { type: 'object', properties: {
      id: { type: 'string' }, gravidade: { type: 'string', enum: ['critica', 'alta', 'media', 'baixa'] },
      titulo: { type: 'string' }, arquivo: { type: 'string' }, descricao: { type: 'string' },
      prova: { type: 'string' }, correcao: { type: 'string' } },
      required: ['id', 'gravidade', 'titulo', 'arquivo', 'descricao', 'prova', 'correcao'] } },
    cobertura: { type: 'string' },
  },
  required: ['findings', 'cobertura'],
}
const VERDICTS = {
  type: 'object',
  properties: { verdicts: { type: 'array', items: { type: 'object', properties: {
    id: { type: 'string' }, confirmado: { type: 'boolean' }, gravidade: { type: 'string', enum: ['critica', 'alta', 'media', 'baixa'] },
    evidencia: { type: 'string' } }, required: ['id', 'confirmado', 'gravidade', 'evidencia'] } } },
  required: ['verdicts'],
}

const CONTEXTO = `
Repositório em /home/user/gastromundi. NÃO faça commit, NÃO edite arquivos do repositório, NÃO faça checkout na pasta principal, NÃO faça push: esta é só revisão. A rodada ${RODADA} é o diff \`git diff ${A.base}..${A.commit}\` (compare SEMPRE contra ${A.base}, de onde ela nasceu; a main pode ter andado depois). Use git show e git diff; para rodar testes, sondas ou cenários, crie uma worktree própria em /tmp com \`git worktree add /tmp/r${RODADA}-seg-<foco> ${A.commit}\` e ln -s /home/user/gastromundi/node_modules node_modules, e remova no fim com git worktree remove --force.
${A.restricoes ? 'Restrições da sessão: ' + A.restricoes : ''}
O que a rodada faz: ${A.resumo}
Spec com critérios e resíduos aceitos: ${A.spec}. Resíduos JÁ documentados ali NÃO são achados, a menos que você prove efeito pior do que o spec diz.
Regras do projeto (CLAUDE.md): isolamento entre estabelecimentos inegociável; credencial nunca em log, erro ou console; guarda de super-admin IS NOT TRUE; produção SÓ EM LEITURA e SEM TESTE CONTRA PRODUÇÃO: NÃO chame api.supabase.com, api.anthropic.com nem nada de produção. Para provar algo no banco, use um Postgres descartável dos cenários na sua worktree (CENARIOS_PG_DIR=/var/lib/postgresql/gm-seg-r${RODADA}-<foco> CENARIOS_PG_PORTA=<porta entre ${PORTA} e ${PORTA + 9}, uma por foco> npm run cenarios-banco), desligado (su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D <dir>/data stop -m fast") e apagado no fim; não toque em /var/lib/postgresql/gm-cenarios.
Achado só conta com prova concreta. Gravidade: critica (vazamento entre estabelecimentos, burlar senha ou permissão), alta (burlar a regra nova por caminho comum, ou perder dado ou travar a operação por caminho comum), media, baixa. Lista vazia é válida.`

const REVISORES = [
  { key: 'skills', prompt: `${CONTEXTO}

Seu foco: a revisão de segurança oficial do projeto. Invoque a skill \`security-review\` (ferramenta Skill) sobre as mudanças e, junto, a skill \`security-audit\` no modo guia. Concentre-se em autenticação e autorização (cargo, cadastro ativo, tenant_atual_id, assinatura), SECURITY DEFINER com search_path fixo, privilégios, RLS e a regra RESTRICTIVE por estabelecimento, oráculo de senha e limite de tentativas, isolamento entre estabelecimentos, segredos e dado sensível em erro, log ou retorno. Prefixe os ids com S-.` },
  { key: 'burla', prompt: `${CONTEXTO}

Seu foco: burlar a regra nova como atacante com login comum (cada cargo) pela API, no Postgres descartável quando houver banco envolvido, ou por sondas vitest quando for só app ou função de borda. Tente os caminhos diretos (gravação direta na tabela, upsert, função antiga, pedido forjado), valores estranhos, corrida, outro estabelecimento, e confirme que o uso legítimo de cada cargo continua funcionando. Prefixe os ids com B-.` },
  { key: 'app', prompt: `${CONTEXTO}

Seu foco: o app (React) e a operação. Confira nos arquivos do diff: a tela é intuitiva e diz o que fazer; recusas no lugar certo; recuo quando a função nova ainda não existe no banco (PGRST202/42883) não reabre caminho pior; senha e dado sensível nunca vão para log, Sentry, activity_log, console ou estado persistido; mensagens sem travessão "—" como pontuação, sem emoji, sem jargão ("banco", "RPC", código cru); nada de Supabase na tela. Rode os testes dos arquivos do diff se precisar provar algo. Prefixe os ids com A-.` },
]

phase('Segurança')
const seguranca = await pipeline(
  REVISORES,
  (r) => agent(r.prompt, { label: `seguranca:r${RODADA}:${r.key}`, phase: 'Segurança', schema: FINDINGS }),
  (achados, r) => {
    if (!achados) return { key: r.key, erro: 'revisor sem resposta', findings: [], verdicts: [] }
    if (!achados.findings.length) return { key: r.key, cobertura: achados.cobertura, findings: [], verdicts: [] }
    return agent(`${CONTEXTO}

Você é o verificador adversarial. Outro revisor (foco: ${r.key}) apontou os achados abaixo. Para CADA um, tente REFUTAR: reproduza (Postgres descartável, sonda vitest ou código exato), confira se o spec já documenta o efeito como resíduo aceito, e se a gravidade está certa. Confirme só o que você mesmo reproduziu ou viu no código exato. Na dúvida, confirmado=false e diga o que faltou. Um veredito por id.

Achados:
${JSON.stringify(achados.findings, null, 2)}`, { label: `verificar:r${RODADA}:${r.key}`, phase: 'Verificar', schema: VERDICTS })
      .then((v) => ({ key: r.key, cobertura: achados.cobertura, findings: achados.findings, verdicts: v ? v.verdicts : null }))
  },
)
return { rodada: RODADA, commit: A.commit, seguranca: seguranca.filter(Boolean) }
