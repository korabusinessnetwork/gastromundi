import { useEffect, useRef } from "react";
import { LuSend, LuLoaderCircle, LuTriangleAlert, LuRotateCw, LuCircleCheck } from "react-icons/lu";
import { useEmissorDeNotas } from "@/features/fiscal/hooks/useEmissorDeNotas";
import { oQueFaltaParaCadastrarNoEmissor } from "@/features/fiscal/regras/validarConfigFiscal";
import "./EmissorDeNotas.css";

const NOMES = { sefaz: "Direto na Sefaz", brasilnfe: "Brasil NFe" };
const SELOS = { nao_cadastrada: "Ainda não cadastrado", cadastrada: "Cadastrado", recusada: "Cadastro recusado" };

// O servidor devolve, no 412, a lista do que falta. Os códigos conhecidos
// viram frase; o que vier diferente aparece como veio.
const ROTULOS_FALTA = {
  certificado: "Certificado digital válido",
  csc: "Senha do CSC",
  senha_csc: "Senha do CSC",
  csc_id: "ID do CSC",
  ie: "Inscrição Estadual",
  cnpj: "CNPJ",
};

const dataBr = (iso) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "";
};

/**
 * <EmissorDeNotas>, o quadro da Configuração fiscal que diz por onde as notas
 * do estabelecimento saem (rodada 241).
 *
 * Direto na Sefaz é o padrão e não pede nada. Com Brasil NFe (escolha da
 * plataforma, feita no Console), o estabelecimento precisa estar cadastrado no
 * emissor: o quadro diz a situação em português do dia a dia e tem UM botão,
 * que cadastra a empresa com o certificado, a senha do CSC e a Inscrição
 * Estadual que o dono já enviou nesta mesma tela. O dono não abre conta nem
 * entra no site do emissor.
 *
 * Por que é intuitivo (Princípio nº1): a primeira linha responde "por onde as
 * minhas notas saem?"; a situação é um selo com três palavras possíveis
 * (Ainda não cadastrado, Cadastrado, Cadastro recusado), e a recusa vem com o
 * motivo. O botão diz o que faz ("Cadastrar no emissor", ou "Atualizar
 * cadastro" quando já está cadastrado) e, quando não pode ser usado, fica
 * desabilitado com a lista do que falta, em vez de deixar o servidor recusar.
 * Carregando, erro e sucesso aparecem na hora, no próprio quadro.
 *
 * Banco sem a migration da rodada 240: a camada de dados devolve Direto na
 * Sefaz com `disponivel: false`, e o quadro só mostra isso, sem erro técnico.
 *
 * @param {{podeEditar: boolean, ficha: object|null|undefined, config: object, aoMudar?: (s: object|null) => void}} props
 *   `aoMudar` recebe a situação lida, `{ semPermissao: true }` quando o
 *   usuário não pode ler o emissor (não é admin nem gerente) ou
 *   `{ erroLeitura: true }` quando a leitura falhou.
 *   `ficha` é a ficha do certificado (undefined enquanto carrega); `config` é
 *   o que está SALVO na Configuração fiscal.
 */
export default function EmissorDeNotas({ podeEditar, ficha, config, aoMudar }) {
  const { situacao, carregando, erro, cadastrando, retorno, cadastrar, recarregar } = useEmissorDeNotas();
  const aoMudarRef = useRef(aoMudar);
  aoMudarRef.current = aoMudar;
  // Com a leitura em erro, a tela de cima recebe `{ erroLeitura: true }` e não
  // afirma "Tudo pronto para emitir" sem saber por onde as notas saem. A
  // recusa por permissão não é falha técnica: vai com a marca própria.
  useEffect(() => {
    if (carregando) return;
    let marca = situacao;
    if (erro) marca = erro.semPermissao ? { semPermissao: true } : { erroLeitura: true };
    aoMudarRef.current?.(marca);
  }, [situacao, carregando, erro]);

  const cabecalho = (
    <div className="emissor-notas__topo">
      <LuSend size={20} className="emissor-notas__icone" aria-hidden="true" />
      <h2 id="emissor-notas-titulo" className="emissor-notas__titulo">Emissor de notas</h2>
    </div>
  );

  if (carregando) {
    return (
      <section className="emissor-notas" aria-labelledby="emissor-notas-titulo" aria-busy="true">
        {cabecalho}
        <p className="emissor-notas__ajuda">
          <LuLoaderCircle size={15} className="emissor-notas__spinner" aria-hidden="true" /> Conferindo por onde as notas saem...
        </p>
      </section>
    );
  }

  if (erro) {
    return (
      <section className="emissor-notas" aria-labelledby="emissor-notas-titulo">
        {cabecalho}
        {erro.semPermissao ? (
          <p className="emissor-notas__ajuda" role="status">{erro.message}</p>
        ) : (
          <div className="emissor-notas__erro" role="alert">
            <span><LuTriangleAlert size={16} aria-hidden="true" /> {erro.message}</span>
            <button type="button" className="emissor-notas__btn" onClick={recarregar}>
              <LuRotateCw size={15} aria-hidden="true" /> Tentar de novo
            </button>
          </div>
        )}
      </section>
    );
  }

  const provedor = situacao?.provedor === "brasilnfe" && situacao?.disponivel ? "brasilnfe" : "sefaz";

  if (provedor === "sefaz") {
    return (
      <section className="emissor-notas" aria-labelledby="emissor-notas-titulo">
        {cabecalho}
        <p className="emissor-notas__por-onde">
          <span className="emissor-notas__rotulo">Por onde as notas saem</span>
          <strong className="emissor-notas__nome">{NOMES.sefaz}</strong>
        </p>
        <p className="emissor-notas__ajuda">
          O sistema manda cada nota direto para a Sefaz do seu estado. Não há nada para fazer aqui.
        </p>
      </section>
    );
  }

  const estado = situacao.situacao ?? "nao_cadastrada";
  const faltaLocal = ficha === undefined ? [] : oQueFaltaParaCadastrarNoEmissor(config, ficha);
  const bloqueado = !podeEditar || ficha === undefined || faltaLocal.length > 0 || cadastrando;

  return (
    <section className="emissor-notas" aria-labelledby="emissor-notas-titulo">
      {cabecalho}
      <p className="emissor-notas__por-onde">
        <span className="emissor-notas__rotulo">Por onde as notas saem</span>
        <strong className="emissor-notas__nome">{NOMES.brasilnfe}</strong>
      </p>
      <p className="emissor-notas__ajuda">
        As notas saem por um emissor parceiro do sistema. Você não precisa abrir conta nem entrar no site dele:
        o botão abaixo cadastra a sua empresa com os dados que você já enviou nesta tela.
      </p>

      <div className={`emissor-notas__situacao emissor-notas__situacao--${estado}`}>
        <span className={`emissor-notas__selo emissor-notas__selo--${estado}`}>{SELOS[estado]}</span>
        <span className="emissor-notas__detalhe">
          {estado === "nao_cadastrada" && "As notas só saem depois do cadastro."}
          {estado === "cadastrada" && `${situacao.atualizadoEm ? `Desde ${dataBr(situacao.atualizadoEm)}. ` : ""}Se trocar o certificado ou a senha do CSC, atualize o cadastro.`}
          {estado === "recusada" && (situacao.mensagem
            ? `Motivo: ${situacao.mensagem} Corrija e cadastre de novo.`
            : "O emissor não disse o motivo. Confira os dados e cadastre de novo.")}
        </span>
      </div>

      {retorno?.tipo === "sucesso" && (
        <p className="emissor-notas__sucesso" role="status">
          <LuCircleCheck size={16} aria-hidden="true" /> {retorno.texto}
        </p>
      )}
      {retorno && retorno.tipo !== "sucesso" && (
        <div className="emissor-notas__erro" role="alert">
          <span><LuTriangleAlert size={16} aria-hidden="true" /> {retorno.texto}</span>
          {retorno.falta?.length > 0 && (
            <ul className="emissor-notas__falta">
              {retorno.falta.map((f) => <li key={f}>{ROTULOS_FALTA[f] ?? f}</li>)}
            </ul>
          )}
        </div>
      )}

      <div className="emissor-notas__acoes">
        <button
          type="button"
          className="emissor-notas__btn emissor-notas__btn--principal"
          onClick={cadastrar}
          disabled={bloqueado}
        >
          {cadastrando
            ? (<><LuLoaderCircle size={15} className="emissor-notas__spinner" aria-hidden="true" /> Cadastrando...</>)
            : estado === "cadastrada" ? "Atualizar cadastro" : "Cadastrar no emissor"}
        </button>
      </div>

      {!podeEditar && (
        <p className="emissor-notas__ajuda">Só o dono do estabelecimento pode cadastrar no emissor.</p>
      )}
      {podeEditar && faltaLocal.length > 0 && (
        <div className="emissor-notas__pre">
          <p className="emissor-notas__ajuda">Para cadastrar, falta:</p>
          <ul className="emissor-notas__falta" aria-label="O que falta para cadastrar">
            {faltaLocal.map((f) => <li key={f.chave}>{f.texto}</li>)}
          </ul>
        </div>
      )}
    </section>
  );
}
