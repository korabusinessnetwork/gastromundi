export const meta = {
  name: 'rodada-paralela',
  description: 'Uma rodada do método paralelo do GastroMundi: construção em worktree isolada, revisão adversarial com até duas voltas de ajuste e revisão de segurança com três focos e verificadores',
  whenToUse: 'Toda rodada de construção do GastroMundi; várias rodadas independentes rodam ao mesmo tempo, cada uma num chamado deste fluxo, com território e números reservados próprios (método paralelo, decisão 052 de memory/decisions.md)',
  phases: [
    { title: 'Construir', detail: 'spec, migration, app e testes em worktree isolada' },
    { title: 'Revisar', detail: 'revisor adversarial independente' },
    { title: 'Ajustar', detail: 'até duas voltas de ajuste e nova revisão' },
    { title: 'Segurança', detail: 'três revisores de segurança' },
    { title: 'Verificar', detail: 'um verificador adversarial por revisor' },
  ],
}

// Argumentos (todos texto, menos onde dito):
//   rodada      número da rodada, por exemplo "213"
//   titulo      uma linha, o que a rodada resolve
//   tarefa      o pedido completo: item do backlog, decisões do dono, desenho recomendado, o que entregar
//   territorio  os arquivos e pastas que esta rodada pode mexer, e os que são de outras rodadas em paralelo
//   migration   nome reservado da migration (sem .sql), ou "" se a rodada não tem migration
//   cenario     número reservado do cenário de banco, ou "" se não tem
//   spec        caminho do spec, por exemplo "specs/abrir-e-fechar-caixa-pelo-banco.md"
//   prefixo     prefixo do commit, por exemplo "fix(caixa)"
//   restricoes  restrições da sessão (por exemplo "não mexer no delivery"), ou ""
//   base        de onde a branch nasce; padrão "origin/main"
const A = args || {}
const RODADA = String(A.rodada || '')
const BASE_INICIAL = A.base || 'origin/main'
const MIGRATION = A.migration || ''
const CENARIO = A.cenario || ''
const PREFIXO = A.prefixo || 'fix'
const SPEC = A.spec || ''
if (!RODADA || !A.tarefa || !A.territorio || !SPEC) {
  return { erro: 'faltam argumentos: rodada, tarefa, territorio e spec são obrigatórios' }
}

const RESULTADO = {
  type: 'object',
  properties: {
    branch: { type: 'string' }, commit: { type: 'string' }, resumo: { type: 'string' },
    testes_novos: { type: 'integer' }, vistos_falhando_antes: { type: 'boolean' },
    lint: { type: 'string' }, suite: { type: 'string' }, build: { type: 'string' }, cenarios: { type: 'string' },
    decisoes: { type: 'array', items: { type: 'string' } }, pendencias_do_dono: { type: 'array', items: { type: 'string' } },
    fora_do_territorio: { type: 'string', description: 'vazio se não mexeu fora do território; senão, o arquivo e o motivo' },
  },
  required: ['branch', 'commit', 'resumo', 'testes_novos', 'vistos_falhando_antes', 'lint', 'suite', 'build', 'cenarios', 'decisoes', 'pendencias_do_dono', 'fora_do_territorio'],
}
const REVISAO = {
  type: 'object',
  properties: {
    veredito: { type: 'string', enum: ['aprovado', 'ressalvas'] },
    problemas: { type: 'array', items: { type: 'object', properties: {
      gravidade: { type: 'string', enum: ['critico', 'importante', 'menor'] }, descricao: { type: 'string' },
      arquivo: { type: 'string' }, correcao: { type: 'string' } }, required: ['gravidade', 'descricao', 'arquivo', 'correcao'] } },
  },
  required: ['veredito', 'problemas'],
}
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

// Portas próprias por rodada, para várias rodadas em paralelo não dividirem o Postgres dos cenários.
const n = Number(RODADA) || 0
const PORTA_CONSTRUCAO = 55000 + (n % 100) * 10
const PORTA_REVISAO = 57000 + (n % 100) * 10
const PORTA_SEGURANCA = 58000 + (n % 100) * 10

const RESERVAS = `NÚMEROS RESERVADOS PARA ESTA RODADA (método paralelo: outras rodadas rodam ao mesmo tempo e têm os delas): ${MIGRATION ? 'migration supabase/migrations/' + MIGRATION + '.sql (termina com SELECT public.vigia_aceitar(\'' + MIGRATION + '\') e entra na lista de reaplicação de scripts/cenarios-banco/rodar.sh)' : 'esta rodada NÃO tem migration; se descobrir que precisa, pare e diga em fora_do_territorio'}${CENARIO ? '; cenário scripts/cenarios-banco/' + CENARIO + '-<nome>.sql, com o sufixo ' + CENARIO + ' em todas as funções auxiliares (teste.*' + CENARIO + '), ids, logins e códigos de teste, porque os cenários rodam todos no mesmo banco' : ''}. Não use outro número.`

const REGRAS = `Siga o CLAUDE.md (já no seu contexto): intuitividade, sem travessão nem emoji em texto de tela, TDD (teste falhando antes, pelo motivo certo), segurança multi-estabelecimento, organização por domínio. Escreva resumo, spec e commit em português, sem travessão.
${A.restricoes ? 'RESTRIÇÕES DA SESSÃO: ' + A.restricoes : ''}
TERRITÓRIO (método paralelo): ${A.territorio}
Arquivos compartilhados entre rodadas (scripts/cenarios-banco/rodar.sh, supabase/schema.sql, docs/03_REGRAS_DE_NEGOCIO/*.md) podem ser editados só no trecho desta rodada; o integrador resolve a junção. Se precisar mexer em arquivo de outra rodada, pare e descreva em fora_do_territorio.
${RESERVAS}
Se não houver node_modules na worktree: ln -s /home/user/gastromundi/node_modules node_modules; git add só com caminhos explícitos, nunca node_modules.
Rode npm run lint, npm test completo e npm run build; com migration, rode também npm run cenarios-banco com CENARIOS_PG_DIR=/var/lib/postgresql/gm-cen-r${RODADA}-<sufixo> e CENARIOS_PG_PORTA entre ${PORTA_CONSTRUCAO} e ${PORTA_CONSTRUCAO + 9} (desligue com su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D <dir>/data stop -m fast" e apague a pasta no fim; nunca toque em /var/lib/postgresql/gm-cenarios). Sem migration, diga "sem migration" em cenarios.
NÃO faça push, NÃO toque em produção, NÃO edite specs/_loop.md, docs/09_BACKLOG/*, .full-auto/* nem src/features/apex/regras/notasDeAtualizacao.js (são da integração). Commit terminando com:
   Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
   Claude-Session: https://claude.ai/code/session_01R1ctxLoqmjmXJvNSz6hSWh
Devolva branch (git branch --show-current) e commit (git rev-parse HEAD).`

phase('Construir')
const feito = await agent(`Você trabalha no repositório GastroMundi (React + Vite + Supabase, PDV SaaS multi-estabelecimento), numa git worktree isolada. Crie a branch: git checkout -b rodada-${RODADA} ${BASE_INICIAL} (leia git log -3 antes).

RODADA ${RODADA}: ${A.titulo || ''}

${A.tarefa}

Entregue também o spec ${SPEC} no formato dos specs do projeto (specs/ tem os modelos das rodadas 207 a 212): escopo, fora de escopo, decisões, arquivos, critérios numerados com a prova de cada um, edge cases, ordem segura de publicação e resíduos.

${REGRAS}
UM commit: ${PREFIXO}: ... (rodada ${RODADA}).`, { label: `construir:r${RODADA}`, phase: 'Construir', isolation: 'worktree', schema: RESULTADO })
if (!feito || !feito.commit) return { rodada: RODADA, construcao: feito, revisoes: [], seguranca: [] }

const revisar = (commit, base, volta, resumo) => agent(`Você é um REVISOR ADVERSARIAL independente, com lente de segurança e de operação (o que trava ou perde dado de quem usa o sistema). Repositório em /home/user/gastromundi. SOMENTE LEITURA: não edite nada, não faça checkout nem commit na pasta principal (use git show e git diff; para rodar testes, sondas ou cenários, use uma worktree própria em /tmp com git worktree add /tmp/r${RODADA}-rev${volta} ${commit} e ln -s /home/user/gastromundi/node_modules node_modules, Postgres com CENARIOS_PG_DIR próprio e porta entre ${PORTA_REVISAO} e ${PORTA_REVISAO + 9}, desligado e apagado no fim; remova a worktree; nunca toque em /var/lib/postgresql/gm-cenarios; nada de produção).
Revise ${volta === 0 ? 'a rodada ' + RODADA : 'a volta ' + volta + ' de ajuste da rodada ' + RODADA}: git diff ${base}..${commit}. A tarefa:
${A.tarefa}
Procure com prova: burla da regra nova pela API ou pela tela; dado de outro estabelecimento; uso legítimo recusado ou travado; dado perdido; a aba aberta antes do deploy; o que mudou fora do território (${A.territorio}); texto de tela fora das regras; o spec dizendo algo que o código não faz.
Resumo do autor: ${resumo}
Classifique cada problema como critico, importante ou menor. "aprovado" só sem critico nem importante.`, { label: `revisar:r${RODADA}` + (volta ? '-v' + volta : ''), phase: 'Revisar', schema: REVISAO })

const revisoes = []
let base = BASE_INICIAL
let atual = feito
let rev = await revisar(feito.commit, base, 0, feito.resumo)
revisoes.push({ commit: feito.commit, revisao: rev })
for (let volta = 1; volta <= 2 && rev && rev.veredito !== 'aprovado'; volta++) {
  phase('Ajustar')
  const pedidos = rev.problemas.filter(p => p.gravidade !== 'menor')
  const menores = rev.problemas.filter(p => p.gravidade === 'menor')
  const aj = await agent(`Você trabalha no repositório GastroMundi numa git worktree isolada. Rode: git checkout -b rodada-${RODADA}-ajuste${volta} ${atual.commit} (rodada ${RODADA}: ${A.titulo || ''}; spec em ${SPEC}). Leia git log -3 e o diff de ${BASE_INICIAL} até HEAD antes.
O revisor independente pediu (confirme cada ponto no código; se discordar com prova, diga e registre no spec):
OBRIGATÓRIOS: ${JSON.stringify(pedidos)}
MENORES (corrija os baratos e seguros; os outros, registre no spec como resíduo): ${JSON.stringify(menores)}
Atualize o spec com uma seção "Ajuste ${volta} da revisão" e os critérios novos.
${REGRAS}
UM commit por cima: ${PREFIXO}: ... (ajuste ${volta} da revisão da rodada ${RODADA}).`, { label: `ajustar:r${RODADA}-v${volta}`, phase: 'Ajustar', isolation: 'worktree', schema: RESULTADO })
  if (!aj || !aj.commit) break
  base = atual.commit
  atual = aj
  rev = await revisar(aj.commit, base, volta, aj.resumo)
  revisoes.push({ commit: aj.commit, revisao: rev })
}

const COMMIT = atual.commit
const CONTEXTO = `
Repositório em /home/user/gastromundi. NÃO faça commit, NÃO edite arquivos do repositório, NÃO faça checkout na pasta principal, NÃO faça push: esta é só revisão. A rodada ${RODADA} é o diff \`git diff ${BASE_INICIAL}..${COMMIT}\` (use git show e git diff; para rodar testes, sondas ou cenários, crie uma worktree própria em /tmp com \`git worktree add /tmp/r${RODADA}-seg-<foco> ${COMMIT}\` e ln -s /home/user/gastromundi/node_modules node_modules, e remova no fim com git worktree remove --force).
O que a rodada faz: ${A.tarefa}
Resumo do autor: ${atual.resumo}
Spec com critérios e resíduos aceitos: ${SPEC}. Resíduos JÁ documentados ali NÃO são achados, a menos que você prove efeito pior do que o spec diz.
Regras do projeto (CLAUDE.md): isolamento entre estabelecimentos inegociável; credencial nunca em log, erro ou console; guarda de super-admin IS NOT TRUE; produção SÓ EM LEITURA e SEM TESTE CONTRA PRODUÇÃO: NÃO chame api.supabase.com nem nada de produção. Para provar algo no banco, use um Postgres descartável dos cenários na sua worktree (CENARIOS_PG_DIR=/var/lib/postgresql/gm-seg-r${RODADA}-<foco> CENARIOS_PG_PORTA=<porta entre ${PORTA_SEGURANCA} e ${PORTA_SEGURANCA + 9}, uma por foco> npm run cenarios-banco), desligado e apagado no fim; não toque em /var/lib/postgresql/gm-cenarios.
Achado só conta com prova concreta. Gravidade: critica (vazamento entre estabelecimentos, burlar senha ou permissão), alta (burlar a regra nova por caminho comum, ou perder dado ou travar a operação por caminho comum), media, baixa. Lista vazia é válida.`
const REVISORES = [
  { key: 'skills', prompt: `${CONTEXTO}

Seu foco: a revisão de segurança oficial do projeto. Invoque a skill \`security-review\` (ferramenta Skill) sobre as mudanças e, junto, a skill \`security-audit\` no modo guia. Concentre-se em autenticação e autorização (cargo, cadastro ativo, tenant_atual_id, assinatura), SECURITY DEFINER com search_path fixo, privilégios, RLS e a regra RESTRICTIVE por estabelecimento, oráculo de senha e limite de tentativas, isolamento entre estabelecimentos e dado sensível em erro, log ou retorno. Prefixe os ids com S-.` },
  { key: 'burla', prompt: `${CONTEXTO}

Seu foco: burlar a regra nova como atacante com login comum (cada cargo) pela API do PostgREST, no Postgres descartável quando houver banco envolvido, ou por sondas vitest quando for só app. Tente os caminhos diretos (gravação direta na tabela, upsert, função antiga), valores estranhos, corrida, outro estabelecimento, e confirme que o uso legítimo de cada cargo continua funcionando. Prefixe os ids com B-.` },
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
return { rodada: RODADA, construcao: feito, final: atual, revisoes, seguranca: seguranca.filter(Boolean) }
