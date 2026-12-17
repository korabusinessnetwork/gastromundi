import { existsSync, readdirSync, readFileSync } from "fs";
import { join } from "path";
import { describe, it, expect } from "vitest";

/**
 * Guard da 20270130 (C6 da varredura de 2026-12-17, rodada 188).
 *
 * A triagem de um relato (situação, plano, decisão do dono) é o que a sessão
 * noturna lê para corrigir e publicar. Antes desta migration, qualquer
 * funcionário logado inseria o relato já 'aprovado' com um plano dele, e
 * gerente ou admin mudava a triagem do próprio estabelecimento, pulando a
 * aprovação do dono da plataforma.
 *
 * O gatilho decide por `current_user`, e não pelo token. Dentro das RPCs do
 * Console (SECURITY DEFINER) o token continua dizendo 'authenticated', mas
 * `current_user` vira o dono da função; é isso que deixa a RPC passar e barra
 * a chamada direta. Pelo mesmo motivo a função do gatilho não pode ser
 * SECURITY DEFINER: `current_user` seria sempre o dono e a trava nunca agiria.
 *
 * Comportamento real em scripts/cenarios-banco/91-feedbacks-triagem.sql.
 */

const RAIZ = process.cwd();
const ler = (arquivo) => readFileSync(join(RAIZ, arquivo), "utf8").replace(/\r/g, "");
const semComentario = (sql) => sql.split("\n").map((l) => l.replace(/--.*$/, "")).join("\n");

const NOME = "20270130_feedbacks_triagem_protegida";
const SQL = semComentario(ler(`supabase/migrations/${NOME}.sql`));
const FUNCAO = "public.feedbacks_proteger_triagem";

// Os campos de triagem são os que a migration da triagem criou. Ler de lá
// impede que um campo novo de triagem fique fora da trava sem ninguém notar.
const CAMPOS = [...semComentario(ler("supabase/migrations/20261225_feedbacks_triagem.sql"))
  .matchAll(/ADD COLUMN IF NOT EXISTS (\w+)/g)].map((m) => m[1]);

const corpoDaFuncao = (sql) => {
  const inicio = sql.indexOf(`CREATE OR REPLACE FUNCTION ${FUNCAO}()`);
  if (inicio < 0) return "";
  const fim = sql.indexOf("$$;", inicio);
  return sql.slice(inicio, fim);
};

/**
 * Proíbe as formas do defeito. Devolve a lista de problemas; vazia é correta.
 */
function problemasDaTrava(sql) {
  const corpo = corpoDaFuncao(sql);
  if (!corpo) return ["sem a função do gatilho"];
  const problemas = [];

  // Quem é barrado: usuário comum, decidido por current_user.
  if (!/IF current_user NOT IN \('authenticated', 'anon'\) THEN\s+RETURN NEW;/.test(corpo)) {
    problemas.push("não deixa passar quem não é usuário comum (RPC do Console, servidor)");
  }
  // Pelo token, a RPC do Console também é 'authenticated': a trava a barraria.
  if (/auth\.(role|jwt|uid)\(\)|session_user/.test(corpo)) {
    problemas.push("decide pelo token ou pela sessão, e barra as RPCs do Console");
  }
  // Como dono, current_user nunca é 'authenticated': a trava não agiria.
  if (/SECURITY DEFINER/.test(corpo)) problemas.push("a função do gatilho roda como dono");
  if (!/SET search_path = public/.test(corpo)) problemas.push("sem search_path fixo");

  const insercao = corpo.match(/IF TG_OP = 'INSERT' THEN([\s\S]*?)RETURN NEW;/)?.[1] ?? "";
  const alteracao = corpo.slice(corpo.indexOf("RETURN NEW;", corpo.indexOf("TG_OP = 'INSERT'")));
  for (const campo of CAMPOS) {
    if (!new RegExp(`NEW\\.${campo}\\s*:=\\s*NULL;`).test(insercao)) {
      problemas.push(`o relato novo pode nascer com ${campo}`);
    }
    if (!new RegExp(`NEW\\.${campo}\\s+IS DISTINCT FROM OLD\\.${campo}\\b`).test(alteracao)) {
      problemas.push(`a alteração pode mudar ${campo}`);
    }
  }
  if (!/RAISE EXCEPTION '[^']+'\s+USING ERRCODE = 'insufficient_privilege';/.test(alteracao)) {
    problemas.push("a alteração de triagem não é recusada");
  }
  return problemas;
}

describe(`feedbacks, triagem protegida (${NOME})`, () => {
  it("os campos de triagem são os sete da migration da triagem", () => {
    expect(CAMPOS).toEqual(["triagem", "triagem_nota", "triagem_em", "plano", "decisao_obs", "decidido_em", "decidido_por"]);
  });

  it("o gatilho zera a triagem do relato novo e recusa mudança nela, só para usuário comum", () => {
    expect(problemasDaTrava(SQL)).toEqual([]);
  });

  it("a conferência pega o campo esquecido (prova da regex)", () => {
    const semPlano = SQL.replace(/NEW\.plano\s*:=\s*NULL;/, "").replace(/OR NEW\.plano\s+IS DISTINCT FROM OLD\.plano/, "");
    expect(problemasDaTrava(semPlano)).toEqual([
      "o relato novo pode nascer com plano",
      "a alteração pode mudar plano",
    ]);
  });

  it("a conferência pega a trava que decide pelo token (prova da regex)", () => {
    const peloToken = SQL.replace("IF current_user NOT IN", "IF coalesce(auth.role(), '') NOT IN");
    expect(problemasDaTrava(peloToken)).toContain("decide pelo token ou pela sessão, e barra as RPCs do Console");
  });

  it("a conferência pega a função do gatilho rodando como dono (prova da regex)", () => {
    const comoDono = SQL.replace("LANGUAGE plpgsql\nSET search_path = public", "LANGUAGE plpgsql\nSECURITY DEFINER\nSET search_path = public");
    expect(problemasDaTrava(comoDono)).toEqual(["a função do gatilho roda como dono"]);
  });

  it("a conferência pega a versão sem gatilho (a 20270109)", () => {
    expect(problemasDaTrava(semComentario(ler("supabase/migrations/20270109_seguranca_fina.sql")))).toEqual(["sem a função do gatilho"]);
  });

  it("o gatilho vale para inserir e para alterar, linha a linha, e reaplica sem erro", () => {
    expect(SQL).toMatch(/DROP TRIGGER IF EXISTS feedbacks_proteger_triagem ON public\.feedbacks;\s*CREATE TRIGGER feedbacks_proteger_triagem\s+BEFORE INSERT OR UPDATE ON public\.feedbacks\s+FOR EACH ROW EXECUTE FUNCTION public\.feedbacks_proteger_triagem\(\);/);
  });

  it("ninguém de fora chama a função do gatilho", () => {
    expect(SQL).toContain(`REVOKE ALL ON FUNCTION ${FUNCAO}() FROM PUBLIC, anon, authenticated;`);
  });

  it("avisa o vigia do banco", () => {
    expect(SQL.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME}');`)).toBe(true);
  });

});

/**
 * Guard da 20270131 (TD030, rodada 194).
 *
 * A trava da 20270130 protege só os sete campos da triagem. Gerente e admin
 * continuavam podendo mudar o texto, a tela e o autor (regra
 * feedbacks_resolver_gerencia, 20270109) depois que o dono aprovou o plano, e a
 * sessão noturna lê o texto junto com o plano: um texto trocado depois da
 * aprovação faria ela agir sobre algo que o dono não leu. A 20270131 recria a
 * função do gatilho mantendo tudo e acrescenta: no UPDATE de usuário comum,
 * relato com triagem não muda em coluna nenhuma além de `resolvido`.
 *
 * Quem conta é a definição VIGENTE da função (a da última migration que a
 * recria): uma migration futura que volte atrás reprova a suíte.
 * Comportamento real no bloco 6 de scripts/cenarios-banco/91-feedbacks-triagem.sql.
 */
const NOME_TEXTO = "20270131_feedbacks_texto_travado";
const lerSeExiste = (arquivo) => (existsSync(join(RAIZ, arquivo)) ? ler(arquivo) : "");
const SQL_TEXTO = semComentario(lerSeExiste(`supabase/migrations/${NOME_TEXTO}.sql`));
const MIGRATIONS = readdirSync(join(RAIZ, "supabase/migrations")).filter((n) => n.endsWith(".sql")).sort();
const lerMigration = (nome) => semComentario(ler(`supabase/migrations/${nome}`));

// As colunas do relato são as da criação da tabela e as que qualquer migration
// acrescentou depois. Ler de lá impede que uma coluna nova fique editável
// depois da triagem sem ninguém notar.
const COLUNAS = (() => {
  const criacao = lerMigration("20261218_feedbacks.sql")
    .match(/CREATE TABLE IF NOT EXISTS public\.feedbacks \(([\s\S]*?)\n\);/)?.[1] ?? "";
  const daCriacao = [...criacao.matchAll(/^\s+(\w+)\s+(?:uuid|text|integer|boolean|timestamptz)\b/gm)].map((m) => m[1]);
  const acrescentadas = MIGRATIONS.flatMap((n) => [...lerMigration(n).matchAll(/ALTER TABLE public\.feedbacks\b([^;]*);/g)]
    .flatMap((m) => [...m[1].matchAll(/ADD COLUMN (?:IF NOT EXISTS )?(\w+)/g)].map((c) => c[1])));
  return [...new Set([...daCriacao, ...acrescentadas])];
})();
// Os campos da triagem já têm a trava própria; resolvido fica livre de propósito.
const COLUNAS_DO_RELATO = COLUNAS.filter((c) => c !== "resolvido" && !CAMPOS.includes(c));

const DEFINE_A_FUNCAO = `CREATE OR REPLACE FUNCTION ${FUNCAO}()`;
const VIGENTE = MIGRATIONS.filter((n) => lerMigration(n).includes(DEFINE_A_FUNCAO)).at(-1) ?? "";

/**
 * Proíbe as formas do defeito. Devolve a lista de problemas; vazia é correta.
 * Aceita as duas formas da trava: a linha inteira menos `resolvido`
 * (to_jsonb, como a da venda fechada na 20270109) ou coluna a coluna.
 */
function problemasDoRelatoTravado(sql) {
  const corpo = corpoDaFuncao(sql);
  if (!corpo) return ["sem a função do gatilho"];
  const trava = corpo.match(/IF OLD\.triagem IS NOT NULL\s+AND\s+([\s\S]*?)\s+THEN\s+([\s\S]*?)END IF;/);
  if (!trava) return ["o relato analisado continua editável"];
  const [, condicao, acao] = trava;
  const problemas = [];

  if (trava.index < corpo.indexOf("IF current_user NOT IN")) {
    problemas.push("a trava do relato vale também para o Console e o servidor");
  }

  const linha = condicao.match(/to_jsonb\(NEW\)([^)]*)\)?\s*IS DISTINCT FROM\s*\(?to_jsonb\(OLD\)([^)]*)/);
  const cobertas = linha
    ? COLUNAS.filter((c) => ![...`${linha[1]} ${linha[2]}`.matchAll(/'(\w+)'/g)].some((m) => m[1] === c))
    : COLUNAS.filter((c) => new RegExp(`NEW\\.${c}\\s+IS DISTINCT FROM OLD\\.${c}\\b`).test(condicao));
  for (const coluna of COLUNAS_DO_RELATO) {
    if (!cobertas.includes(coluna)) problemas.push(`depois da triagem, dá para mudar ${coluna}`);
  }
  if (cobertas.includes("resolvido")) problemas.push("marcar resolvido deixa de ser livre");

  if (!/RAISE EXCEPTION '[^']+'\s+USING ERRCODE = 'insufficient_privilege';/.test(acao)) {
    problemas.push("a mudança no relato analisado não é recusada");
  }
  return problemas;
}

describe(`feedbacks, o relato fica travado depois da triagem (${NOME_TEXTO})`, () => {
  it("as colunas do relato são as da tabela, fora resolvido e a triagem", () => {
    expect(COLUNAS_DO_RELATO).toEqual(["id", "tenant_id", "origem", "texto", "nota", "tela", "autor", "pedido_id", "created_at"]);
    expect(COLUNAS).toContain("resolvido");
  });

  it("a definição vigente da função mantém a trava da triagem e trava o relato analisado", () => {
    const sql = lerMigration(VIGENTE);
    expect(problemasDaTrava(sql)).toEqual([]);
    expect(problemasDoRelatoTravado(sql)).toEqual([]);
  });

  it("a conferência pega a versão que só protege a triagem (a 20270130)", () => {
    expect(problemasDoRelatoTravado(SQL)).toEqual(["o relato analisado continua editável"]);
  });

  it("a conferência pega a coluna que sai da comparação (prova da regex)", () => {
    const semTexto = SQL_TEXTO.replaceAll("- 'resolvido')", "- ARRAY['resolvido', 'texto'])");
    expect(problemasDoRelatoTravado(semTexto)).toEqual(["depois da triagem, dá para mudar texto"]);
  });

  it("a conferência aceita a trava coluna a coluna e pega a coluna esquecida (prova da regex)", () => {
    const listadas = COLUNAS_DO_RELATO.filter((c) => c !== "autor")
      .map((c) => `NEW.${c} IS DISTINCT FROM OLD.${c}`).join("\n       OR ");
    const colunaAColuna = SQL_TEXTO.replace(/\(to_jsonb\(NEW\)[^)]*\)\s*IS DISTINCT FROM \(to_jsonb\(OLD\)[^)]*\)/, `(${listadas})`);
    expect(colunaAColuna).not.toBe(SQL_TEXTO);
    expect(problemasDoRelatoTravado(colunaAColuna)).toEqual(["depois da triagem, dá para mudar autor"]);
  });

  it("a conferência pega a trava que prende também o resolvido (prova da regex)", () => {
    const prendeTudo = SQL_TEXTO.replaceAll(" - 'resolvido')", ")");
    expect(problemasDoRelatoTravado(prendeTudo)).toEqual(["marcar resolvido deixa de ser livre"]);
  });

  it("a conferência pega a trava que não recusa (prova da regex)", () => {
    const calada = SQL_TEXTO.replace(/(IF OLD\.triagem IS NOT NULL[\s\S]*?THEN\s+)RAISE EXCEPTION[\s\S]*?;/, "$1RETURN OLD;");
    expect(problemasDoRelatoTravado(calada)).toEqual(["a mudança no relato analisado não é recusada"]);
  });

  it("a conferência pega a trava posta antes da passagem do Console e do servidor (prova da regex)", () => {
    const bloco = SQL_TEXTO.match(/ {2}IF OLD\.triagem IS NOT NULL[\s\S]*?END IF;\n/)?.[0] ?? "";
    const antes = SQL_TEXTO.replace(bloco, "").replace("BEGIN\n", `BEGIN\n${bloco}`);
    expect(problemasDoRelatoTravado(antes)).toEqual(["a trava do relato vale também para o Console e o servidor"]);
  });

  it("a migration recria o gatilho, fecha a função para quem é de fora e avisa o vigia", () => {
    expect(problemasDaTrava(SQL_TEXTO)).toEqual([]);
    expect(SQL_TEXTO).toMatch(/DROP TRIGGER IF EXISTS feedbacks_proteger_triagem ON public\.feedbacks;\s*CREATE TRIGGER feedbacks_proteger_triagem\s+BEFORE INSERT OR UPDATE ON public\.feedbacks\s+FOR EACH ROW EXECUTE FUNCTION public\.feedbacks_proteger_triagem\(\);/);
    expect(SQL_TEXTO).toContain(`REVOKE ALL ON FUNCTION ${FUNCAO}() FROM PUBLIC, anon, authenticated;`);
    expect(SQL_TEXTO.trimEnd().endsWith(`SELECT public.vigia_aceitar('${NOME_TEXTO}');`)).toBe(true);
  });
});

/**
 * A assinatura da decisão (`decidido_por`) só prova que o dono aprovou se for
 * de um super-admin de verdade. Nas linhas gravadas antes da 20270130, e na
 * janela entre o merge e a aplicação dela à mão, qualquer funcionário escrevia
 * `decidido_por`: exigir só que esteja preenchida aceita o plano forjado.
 * As consultas do roteiro noturno e da conferência do dono comparam a
 * assinatura com a mesma expressão que as RPCs do Console gravam.
 * Comportamento real no bloco 5 de scripts/cenarios-banco/91-feedbacks-triagem.sql,
 * que roda as duas consultas tiradas do próprio documento.
 */
const ROTEIRO = "docs/05_FLUXOS/CORRECAO_DE_BUGS.md";
const umaLinha = (texto) => texto.replace(/\s+/g, " ").trim();
const SUPER_ADMINS = "select coalesce(au.email, au.id::text) from public.users pu join auth.users au on au.id = pu.auth_id where pu.role = 'plataforma'";
const ASSINATURA_DA_RPC = "decidido_por = COALESCE(auth.jwt() ->> 'email', auth.uid()::text)";
const DECIDIDAS = ["aprovado", "recusado", "ajustar", "corrigindo", "corrigido"];

const consultaAbaixoDe = (doc, titulo) => {
  const inicio = doc.indexOf(`\n${titulo}`);
  if (inicio < 0) return "";
  return doc.slice(inicio).match(/```sql\n([\s\S]*?)```/)?.[1] ?? "";
};

function problemasDoRoteiro(consulta) {
  const sql = umaLinha(consulta);
  const problemas = [];
  if (!sql.includes("f.triagem in ('aprovado', 'corrigindo')")) problemas.push("não lê o que foi aprovado");
  if (!sql.includes(`and f.decidido_por in (${SUPER_ADMINS})`)) {
    problemas.push("aceita assinatura que não é de super-admin");
  }
  return problemas;
}

function problemasDaConferencia(consulta) {
  const sql = umaLinha(consulta);
  const problemas = [];
  const situacoes = sql.match(/f\.triagem in \(([^)]*)\)/)?.[1] ?? "";
  for (const s of DECIDIDAS) if (!situacoes.includes(`'${s}'`)) problemas.push(`não confere ${s}`);
  if (!sql.includes(`(f.decidido_por is null or f.decidido_por not in (${SUPER_ADMINS}))`)) {
    problemas.push("não acusa assinatura falsa ou ausente");
  }
  return problemas;
}

describe("feedbacks, a decisão só vale com a assinatura de um super-admin", () => {
  const doc = ler(ROTEIRO);

  it("as RPCs do Console gravam a assinatura que as consultas comparam", () => {
    for (const m of ["20261225_feedbacks_triagem", "20261228_feedbacks_pedir_ajuste"]) {
      expect(umaLinha(semComentario(ler(`supabase/migrations/${m}.sql`)))).toContain(ASSINATURA_DA_RPC);
    }
  });

  it("a sessão noturna só corrige o plano assinado por um super-admin", () => {
    expect(problemasDoRoteiro(consultaAbaixoDe(doc, "### 1. Corrigir o que foi aprovado"))).toEqual([]);
  });

  it("a conferência do dono acusa assinatura falsa ou ausente em toda situação decidida", () => {
    expect(problemasDaConferencia(consultaAbaixoDe(doc, "### Conferir as assinaturas"))).toEqual([]);
  });

  it("a conferência pega a consulta que só exige a assinatura preenchida (prova da regex)", () => {
    const soPreenchida = `select f.id from public.feedbacks f
 where f.origem = 'equipe' and f.triagem in ('aprovado', 'corrigindo')
   and f.decidido_por is not null`;
    expect(problemasDoRoteiro(soPreenchida)).toEqual(["aceita assinatura que não é de super-admin"]);
    expect(problemasDaConferencia(soPreenchida)).toEqual([
      "não confere recusado", "não confere ajustar", "não confere corrigido", "não acusa assinatura falsa ou ausente",
    ]);
  });
});
