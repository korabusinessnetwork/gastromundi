export const meta = {
  name: 'ajuste-de-rodada',
  description: 'Ajuste de uma rodada do método paralelo do GastroMundi: corrige os pontos da revisão e da revisão de segurança em worktree isolada, com revisão independente e um ajuste extra se ela pedir',
  whenToUse: 'Depois de uma rodada do fluxo rodada-paralela que voltou com pontos a corrigir (decisão 052 de memory/decisions.md)',
  phases: [
    { title: 'Ajustar', detail: 'pontos da revisão em worktree isolada' },
    { title: 'Revisar', detail: 'revisor independente do ajuste' },
  ],
}

// Argumentos:
//   rodada      número da rodada, por exemplo "215"
//   base        commit da rodada sobre o qual o ajuste nasce
//   spec        caminho do spec da rodada
//   prefixo     prefixo do commit, por exemplo "fix(relatorio)"
//   pontos      texto com cada ponto a corrigir (numerado, com a prova e a correção sugerida)
//   territorio  o que o ajuste pode mexer
//   restricoes  restrições da sessão, ou ""
//   migration   nome da migration da rodada ainda não aplicada (pode ser editada no lugar), ou ""
const A = args || {}
const RODADA = String(A.rodada || '')
if (!RODADA || !A.base || !A.spec || !A.pontos || !A.territorio) {
  return { erro: 'faltam argumentos: rodada, base, spec, pontos e territorio são obrigatórios' }
}
const n = Number(RODADA) || 0
const PORTA_AJUSTE = 55500 + (n % 100) * 10
const PORTA_REVISAO = 57500 + (n % 100) * 10

const RESULTADO = {
  type: 'object',
  properties: {
    branch: { type: 'string' }, commit: { type: 'string' }, resumo: { type: 'string' },
    testes_novos: { type: 'integer' }, vistos_falhando_antes: { type: 'boolean' },
    lint: { type: 'string' }, suite: { type: 'string' }, build: { type: 'string' }, cenarios: { type: 'string' },
    decisoes: { type: 'array', items: { type: 'string' } },
  },
  required: ['branch', 'commit', 'resumo', 'testes_novos', 'vistos_falhando_antes', 'lint', 'suite', 'build', 'cenarios', 'decisoes'],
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

const REGRAS = `Siga o CLAUDE.md (já no seu contexto): intuitividade, sem travessão nem emoji em texto de tela, TDD (teste falhando antes, pelo motivo certo), segurança multi-estabelecimento. Escreva em português, sem travessão.
${A.restricoes ? 'RESTRIÇÕES DA SESSÃO: ' + A.restricoes : ''}
TERRITÓRIO (método paralelo): ${A.territorio}
${A.migration ? 'A migration ' + A.migration + ' NÃO foi aplicada: edite no lugar.' : ''}
Se não houver node_modules na worktree: ln -s /home/user/gastromundi/node_modules node_modules; git add só com caminhos explícitos, nunca node_modules.
Rode npm run lint, npm test completo e npm run build; se mexer em migration ou cenário, rode npm run cenarios-banco com CENARIOS_PG_DIR=/var/lib/postgresql/gm-aj-r${RODADA}-<sufixo> e porta entre ${PORTA_AJUSTE} e ${PORTA_AJUSTE + 9}, desligado e apagado no fim; nunca toque em /var/lib/postgresql/gm-cenarios. Sem banco envolvido, diga "sem banco" em cenarios.
NÃO faça push, NÃO toque em produção, NÃO edite specs/_loop.md, docs/09_BACKLOG/*, .full-auto/* nem src/features/apex/regras/notasDeAtualizacao.js. Commit terminando com:
   Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
   Claude-Session: https://claude.ai/code/session_01R1ctxLoqmjmXJvNSz6hSWh
Devolva branch e commit.`

const revisar = (commit, base, resumo, label) => agent(`Você é um REVISOR ADVERSARIAL independente, com lente de segurança e de operação. Repositório em /home/user/gastromundi. SOMENTE LEITURA: não edite nada, não faça checkout nem commit na pasta principal (use git show e git diff; para rodar testes, sondas ou cenários, use uma worktree própria em /tmp com git worktree add /tmp/r${RODADA}-${label} ${commit} e ln -s /home/user/gastromundi/node_modules node_modules, Postgres com CENARIOS_PG_DIR próprio e porta entre ${PORTA_REVISAO} e ${PORTA_REVISAO + 9}, desligado e apagado no fim; remova a worktree; nada de produção).
Revise git diff ${base}..${commit}, o ajuste destes pontos da rodada ${RODADA} (spec ${A.spec}):
${A.pontos}
Confira com prova (sondas, testes, cenários) que cada ponto foi corrigido sem abrir outro, que o uso legítimo continua funcionando e que o spec diz a verdade. Resumo do autor: ${resumo}
Classifique cada problema como critico, importante ou menor. "aprovado" só sem critico nem importante.`, { label: `revisar:r${RODADA}-${label}`, phase: 'Revisar', schema: REVISAO })

phase('Ajustar')
const aj = await agent(`Você trabalha no repositório GastroMundi numa git worktree isolada. Rode: git checkout -b rodada-${RODADA}-ajuste-a ${A.base} (rodada ${RODADA}; spec em ${A.spec}). Leia git log -3 e o diff de origin/main até HEAD antes.

Corrija os pontos abaixo (confira cada um no código antes de mexer; se discordar com prova, diga e registre no spec):
${A.pontos}

Atualize o spec com uma seção "Ajuste da revisão" e os critérios novos, cada um com a prova; corrija o que o ajuste tornar falso no resto do spec.
${REGRAS}
UM commit por cima: ${A.prefixo || 'fix'}: ... (ajuste da revisão da rodada ${RODADA}).`, { label: `ajustar:r${RODADA}`, phase: 'Ajustar', isolation: 'worktree', schema: RESULTADO })
if (!aj || !aj.commit) return { rodada: RODADA, ajuste: aj, revisoes: [] }

const revisoes = []
let atual = aj
let rev = await revisar(aj.commit, A.base, aj.resumo, 'aj1')
revisoes.push({ commit: aj.commit, revisao: rev })
if (rev && rev.veredito !== 'aprovado') {
  phase('Ajustar')
  const pedidos = rev.problemas.filter(p => p.gravidade !== 'menor')
  const menores = rev.problemas.filter(p => p.gravidade === 'menor')
  const aj2 = await agent(`Você trabalha no repositório GastroMundi numa git worktree isolada. Rode: git checkout -b rodada-${RODADA}-ajuste-b ${aj.commit} (rodada ${RODADA}; spec em ${A.spec}). Leia git log -3 e o diff de ${A.base} até HEAD antes.
O revisor independente pediu (confirme cada ponto no código; se discordar com prova, diga e registre no spec):
OBRIGATÓRIOS: ${JSON.stringify(pedidos)}
MENORES (corrija os baratos e seguros; os outros, registre no spec como resíduo): ${JSON.stringify(menores)}
Atualize o spec com uma seção "Segundo ajuste da revisão".
${REGRAS}
UM commit por cima: ${A.prefixo || 'fix'}: ... (segundo ajuste da revisão da rodada ${RODADA}).`, { label: `ajustar:r${RODADA}-b`, phase: 'Ajustar', isolation: 'worktree', schema: RESULTADO })
  if (aj2 && aj2.commit) {
    const rev2 = await revisar(aj2.commit, aj.commit, aj2.resumo, 'aj2')
    revisoes.push({ commit: aj2.commit, revisao: rev2 })
    atual = aj2
  }
}
return { rodada: RODADA, ajuste: aj, final: atual, revisoes }
