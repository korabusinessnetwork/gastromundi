import { useCallback, useEffect, useRef, useState } from "react";
import { LuReceipt, LuLoaderCircle, LuTriangleAlert, LuCircleCheck } from "react-icons/lu";
import { situacaoDosProvedoresPlataforma, definirProvedor } from "@/features/fiscal/dados/provedorFiscal";
import "./NovoEstabelecimentoModal.css";
import "./EmissorDoEstabelecimento.css";

const NOMES = { sefaz: "Direto na Sefaz", brasilnfe: "Brasil NFe" };
const OPCOES = ["sefaz", "brasilnfe"];

const dataBr = (iso) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "";
};

/**
 * "Como este estabelecimento emite nota", no Console da plataforma (rodada
 * 241). Fica na janela de Add-ons do estabelecimento, junto da nota fiscal.
 *
 * O super-admin escolhe Direto na Sefaz (o padrão) ou Brasil NFe e vê a
 * situação do cadastro do estabelecimento no emissor, com o motivo quando foi
 * recusado. Quem decide a permissão é o banco: `fiscal_definir_provedor` e a
 * leitura da lista só respondem à plataforma.
 *
 * Por que é intuitivo (Princípio nº1): duas opções lado a lado, a atual
 * marcada; clicar na outra não troca na hora, abre uma confirmação que diz o
 * que muda ("as próximas notas de X passam a sair pelo Brasil NFe") e o que o
 * estabelecimento precisa fazer depois. A troca muda por onde notas reais
 * saem, então é tratada como ação que pede um sim. O retorno aparece no
 * próprio quadro. Banco sem a migration: o quadro diz que a escolha aparece
 * depois da atualização do banco, sem botão que daria erro. Estabelecimento
 * fora da lista (a lista só traz quem tem Configuração fiscal, e o banco
 * recusa a troca para quem não tem): o quadro diz que falta a Configuração
 * fiscal, sem oferecer a troca. As recusas do banco que tentar de novo não
 * resolve (nota esperando envio) aparecem com o motivo.
 *
 * @param {{tenant: {id: string, nome?: string}}} props
 */
export default function EmissorDoEstabelecimento({ tenant }) {
  const [carregando, setCarregando] = useState(true);
  const [erroLeitura, setErroLeitura] = useState(null);
  const [disponivel, setDisponivel] = useState(true);
  const [linha, setLinha] = useState(null);
  const [confirmando, setConfirmando] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [sucesso, setSucesso] = useState("");
  const ocupado = useRef(false);
  const tenantId = tenant?.id ?? null;
  const nome = tenant?.nome ?? "este estabelecimento";

  const carregar = useCallback(async (valendo = () => true) => {
    setCarregando(true);
    setErroLeitura(null);
    const { data, error } = await situacaoDosProvedoresPlataforma();
    if (!valendo()) return;
    setCarregando(false);
    if (error) { setErroLeitura(error); return; }
    setDisponivel(data.disponivel);
    setLinha(data.lista.find((l) => l.tenantId === tenantId) ?? null);
  }, [tenantId]);

  useEffect(() => {
    let atual = true;
    carregar(() => atual);
    return () => { atual = false; };
  }, [carregar]);

  const provedor = linha?.provedor ?? "sefaz";

  const trocar = async (novo) => {
    if (ocupado.current) return;
    ocupado.current = true;
    setSalvando(true);
    setErro("");
    setSucesso("");
    const { data, error } = await definirProvedor(tenantId, novo);
    ocupado.current = false;
    setSalvando(false);
    setConfirmando(null);
    if (error) { setErro(error.message); return; }
    setLinha((l) => ({
      tenantId, nome, situacao: "nao_cadastrada", mensagem: null, atualizadoEm: null,
      ...(l ?? {}),
      provedor: data.provedor,
    }));
    setSucesso(`Agora as notas de ${nome} saem ${data.provedor === "sefaz" ? "direto na Sefaz" : "pelo Brasil NFe"}.`);
  };

  const escolher = (opcao) => {
    if (opcao === provedor || salvando) return;
    setErro("");
    setSucesso("");
    setConfirmando(opcao);
  };

  return (
    <section className="emissor-estab" aria-labelledby="emissor-estab-titulo">
      <p id="emissor-estab-titulo" className="emissor-estab__titulo">
        <LuReceipt size={16} aria-hidden /> Como este estabelecimento emite nota
      </p>

      {carregando && (
        <p className="emissor-estab__ajuda" role="status">
          <LuLoaderCircle size={15} className="nem-spin" aria-hidden /> Carregando o emissor de notas…
        </p>
      )}

      {!carregando && erroLeitura && (
        <div className="emissor-estab__erro" role="alert">
          <span><LuTriangleAlert size={15} aria-hidden /> {erroLeitura.message}</span>
          {!erroLeitura.semPermissao && (
            <button type="button" className="nem-btn nem-btn--secundario" onClick={() => carregar()}>
              Tentar de novo
            </button>
          )}
        </div>
      )}

      {!carregando && !erroLeitura && !disponivel && (
        <p className="emissor-estab__ajuda" role="status">
          Todos os estabelecimentos emitem direto na Sefaz. A escolha do emissor aparece aqui depois que o banco for atualizado.
        </p>
      )}

      {!carregando && !erroLeitura && disponivel && !linha && (
        <p className="emissor-estab__ajuda" role="status">
          {tenant?.nome ?? "Este estabelecimento"} ainda não preencheu a Configuração fiscal. A escolha do emissor
          aparece aqui depois que o dono preencher.
        </p>
      )}

      {!carregando && !erroLeitura && disponivel && linha && (
        <>
          <div className="emissor-estab__opcoes" role="group" aria-label="Emissor de notas">
            {OPCOES.map((opcao) => (
              <button
                key={opcao}
                type="button"
                className={`emissor-estab__opcao${opcao === provedor ? " emissor-estab__opcao--ativa" : ""}`}
                aria-pressed={opcao === provedor}
                disabled={salvando}
                onClick={() => escolher(opcao)}
              >
                {NOMES[opcao]}
              </button>
            ))}
          </div>
          <p className="emissor-estab__ajuda">
            {provedor === "sefaz"
              ? "As notas vão direto para a Sefaz do estado, sem passar por emissor."
              : "As notas saem pelo Brasil NFe, na conta da plataforma. O estabelecimento é cadastrado pelo dono, na Configuração fiscal."}
          </p>

          {confirmando && (
            <div className="emissor-estab__confirma" role="alertdialog" aria-label={`Trocar para ${NOMES[confirmando]}`}>
              <p className="emissor-estab__confirma-texto">
                <LuTriangleAlert size={16} aria-hidden />
                {confirmando === "brasilnfe"
                  ? `As próximas notas de ${nome} passam a sair pelo Brasil NFe. Elas só saem depois que o dono cadastrar a empresa no emissor, na Configuração fiscal.`
                  : `As próximas notas de ${nome} passam a sair direto na Sefaz, sem o Brasil NFe.`}
              </p>
              <div className="emissor-estab__confirma-acoes">
                <button type="button" className="nem-btn nem-btn--secundario" onClick={() => setConfirmando(null)} disabled={salvando}>
                  Manter {NOMES[provedor]}
                </button>
                <button type="button" className="nem-btn nem-btn--primario" onClick={() => trocar(confirmando)} disabled={salvando}>
                  {salvando ? "Trocando…" : `Trocar para ${NOMES[confirmando]}`}
                </button>
              </div>
            </div>
          )}

          {provedor === "brasilnfe" && (
            <p className={`emissor-estab__situacao emissor-estab__situacao--${linha?.situacao ?? "nao_cadastrada"}`}>
              <strong>Cadastro no emissor: </strong>
              {(linha?.situacao ?? "nao_cadastrada") === "nao_cadastrada" && "Ainda não cadastrado. O dono cadastra na Configuração fiscal."}
              {linha?.situacao === "cadastrada" && (linha.atualizadoEm ? `Cadastrado em ${dataBr(linha.atualizadoEm)}.` : "Cadastrado.")}
              {linha?.situacao === "recusada" && (linha.mensagem ? `Cadastro recusado. Motivo: ${linha.mensagem}` : "Cadastro recusado, sem motivo informado.")}
            </p>
          )}

          {sucesso && (
            <p className="emissor-estab__sucesso" role="status">
              <LuCircleCheck size={15} aria-hidden /> {sucesso}
            </p>
          )}
          {erro && (
            <p className="emissor-estab__erro" role="alert">
              <LuTriangleAlert size={15} aria-hidden /> {erro}
            </p>
          )}
        </>
      )}
    </section>
  );
}
