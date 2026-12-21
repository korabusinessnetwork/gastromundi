import { useEffect, useRef, useState } from "react";
import { LuShieldCheck, LuFileKey, LuTriangleAlert, LuRefreshCw, LuTrash2, LuKeyRound, LuChevronDown, LuPlugZap } from "react-icons/lu";
import {
  lerFichaCertificado, enviarCertificado, enviarCsc, removerCertificado, arquivoParaBase64, testarConexaoSefaz,
} from "@/features/fiscal/dados/certificadoFiscal";
import { situacaoDoCertificado, formatarCnpj } from "@/features/fiscal/regras/certificadoA1";
import "./CertificadoDigital.css";

const dataBr = (iso) => (iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "");

// Certificado digital A1 e senha do CSC DO ESTABELECIMENTO. O arquivo e as
// senhas vão para o servidor, que confere se o CNPJ do certificado é o do
// estabelecimento antes de guardar; a tela só recebe de volta a ficha pública.
// Só o dono (podeEditar) envia, troca e remove; a gerência vê a ficha.
export default function CertificadoDigital({ podeEditar, aoMudar, aoSalvar }) {
  const [ficha, setFicha] = useState(undefined); // undefined = carregando
  const [erroLeitura, setErroLeitura] = useState("");
  const [trocando, setTrocando] = useState(false);
  const [arquivo, setArquivo] = useState(null);
  const [senha, setSenha] = useState("");
  const [csc, setCsc] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [confirmarRemover, setConfirmarRemover] = useState(false);
  // Teste de conexão com a Sefaz: null antes de testar; depois, { tom, mensagem }.
  const [testando, setTestando] = useState(false);
  const [teste, setTeste] = useState(null);
  const campoArquivo = useRef(null);
  // A tela de cima quer saber da ficha; a referência evita recarregar de novo
  // a cada desenho só porque a função mudou de identidade.
  const aoMudarRef = useRef(aoMudar);
  aoMudarRef.current = aoMudar;

  const recarregar = async () => {
    const { data, error } = await lerFichaCertificado();
    if (error) { setErroLeitura("Não deu para carregar o certificado. Recarregue a página."); setFicha(null); return null; }
    setErroLeitura("");
    setFicha(data ?? null);
    aoMudarRef.current?.(data ?? null);
    return data ?? null;
  };
  useEffect(() => { recarregar(); }, []);

  const limparFormulario = () => {
    setArquivo(null); setSenha(""); setErro("");
    if (campoArquivo.current) campoArquivo.current.value = "";
  };

  const enviar = async () => {
    if (!arquivo || !senha || enviando) return;
    setEnviando(true); setErro(""); setAviso("");
    let base64;
    try { base64 = await arquivoParaBase64(arquivo); } catch { setEnviando(false); setErro("Não deu para ler o arquivo. Escolha de novo."); return; }
    const r = await enviarCertificado(base64, senha);
    setEnviando(false);
    if (!r.ok) { setErro(r.erro); return; }
    limparFormulario();
    setTrocando(false);
    setTeste(null);
    // Confere de verdade: só diz que guardou se o certificado aparece
    // gravado. Sem isso, um envio que não terminou passaria calado.
    const gravado = await recarregar();
    if (!gravado) {
      setErro("O certificado não aparece gravado. Tente enviar de novo e, se continuar, fale com o suporte da Kora.");
      return;
    }
    const preencheu = (r.preenchidos ?? []).length > 0;
    setAviso(`Certificado guardado: A1 de ${gravado.titular}, vale até ${dataBr(gravado.valido_ate)}.${preencheu ? " Os dados da empresa foram preenchidos sozinhos." : ""}`);
    aoSalvar?.(r);
  };

  const salvarCsc = async () => {
    if (!csc.trim() || enviando) return;
    setEnviando(true); setErro(""); setAviso("");
    const r = await enviarCsc(csc.trim());
    setEnviando(false);
    if (!r.ok) { setErro(r.erro); return; }
    setCsc("");
    setAviso("Senha do CSC guardada.");
    recarregar();
  };

  const remover = async () => {
    setEnviando(true); setErro(""); setAviso("");
    const r = await removerCertificado();
    setEnviando(false);
    setConfirmarRemover(false);
    if (!r.ok) { setErro(r.erro); return; }
    setTeste(null);
    setAviso("Certificado removido. O estabelecimento não emite nota até enviar outro.");
    recarregar();
  };

  const testarConexao = async () => {
    if (testando || enviando) return;
    setTestando(true); setTeste(null);
    const r = await testarConexaoSefaz();
    setTestando(false);
    if (!r.ok) { setTeste({ tom: "erro", mensagem: r.erro }); return; }
    setTeste({ tom: r.tom ?? (r.conectou ? "sucesso" : "erro"), mensagem: r.mensagem ?? "" });
  };

  if (ficha === undefined) {
    return <section className="certificado-digital" aria-busy="true"><p className="certificado-digital__ajuda">Carregando o certificado...</p></section>;
  }

  const situacao = ficha ? situacaoDoCertificado(ficha.valido_ate) : null;
  const mostrarFormulario = podeEditar && (!ficha || trocando);

  return (
    <section className="certificado-digital" aria-labelledby="certificado-digital-titulo">
      <div className="certificado-digital__topo">
        <LuShieldCheck size={20} className="certificado-digital__icone" aria-hidden="true" />
        <h2 id="certificado-digital-titulo" className="certificado-digital__titulo">Certificado digital</h2>
      </div>
      <p className="certificado-digital__ajuda">
        O certificado A1 da empresa. Com ele, o sistema preenche sozinho o CNPJ, a razão social e o endereço.
        Ele fica guardado em cofre seguro, separado dos outros estabelecimentos.
      </p>

      {erroLeitura && <div className="certificado-digital__erro" role="alert">{erroLeitura}</div>}
      {aviso && <div className="certificado-digital__sucesso" role="status">{aviso}</div>}

      {ficha && (
        <div className={`certificado-digital__ficha certificado-digital__ficha--${situacao.tipo}`}>
          <div className="certificado-digital__ficha-dados">
            <div className="certificado-digital__rotulo-ficha">Certificado guardado, tipo A1 (arquivo)</div>
            <div className="certificado-digital__titular">{ficha.titular}</div>
            <div className="certificado-digital__linha">CNPJ {formatarCnpj(ficha.cnpj)}</div>
            <div className="certificado-digital__linha">Vale até {dataBr(ficha.valido_ate)}</div>
          </div>
          <span className={`certificado-digital__selo certificado-digital__selo--${situacao.tipo}`}>
            {situacao.tipo === "valido" && "Válido"}
            {situacao.tipo === "vence_logo" && (situacao.dias === 0 ? "Vence hoje" : `Vence em ${situacao.dias} dia${situacao.dias === 1 ? "" : "s"}`)}
            {situacao.tipo === "vencido" && "Vencido"}
          </span>
          {podeEditar && !trocando && (
            <div className="certificado-digital__acoes">
              <button type="button" className="certificado-digital__btn" onClick={() => { setTrocando(true); setAviso(""); }} disabled={enviando}>
                <LuRefreshCw size={15} aria-hidden="true" /> Trocar certificado
              </button>
              <button type="button" className="certificado-digital__btn certificado-digital__btn--perigo" onClick={() => setConfirmarRemover(true)} disabled={enviando}>
                <LuTrash2 size={15} aria-hidden="true" /> Remover
              </button>
            </div>
          )}
        </div>
      )}

      {confirmarRemover && (
        <div className="certificado-digital__confirmar" role="alertdialog" aria-label="Remover certificado">
          <LuTriangleAlert size={18} aria-hidden="true" />
          <span>Sem certificado o estabelecimento para de emitir nota. Remover mesmo assim?</span>
          <button type="button" className="certificado-digital__btn" onClick={() => setConfirmarRemover(false)}>Cancelar</button>
          <button type="button" className="certificado-digital__btn certificado-digital__btn--perigo" onClick={remover} disabled={enviando}>Remover</button>
        </div>
      )}

      {!ficha && !erroLeitura && (
        <div className="certificado-digital__vazio" role="status">
          Nenhum certificado guardado.{podeEditar ? " Envie o arquivo .pfx com a senha logo abaixo." : " Só o dono do estabelecimento pode enviar."}
        </div>
      )}

      {mostrarFormulario && (
        <div className="certificado-digital__formulario">
          <span className="certificado-digital__rotulo">Arquivo do certificado (.pfx ou .p12)</span>
          <div className="certificado-digital__escolha">
            <label className="certificado-digital__btn" htmlFor="certificado-arquivo">
              <LuFileKey size={15} aria-hidden="true" /> Escolher arquivo
            </label>
            <span className="certificado-digital__arquivo-nome">{arquivo ? arquivo.name : "Nenhum arquivo escolhido"}</span>
            <input
              id="certificado-arquivo" ref={campoArquivo} type="file" accept=".pfx,.p12,application/x-pkcs12"
              aria-label="Arquivo do certificado (.pfx ou .p12)"
              className="certificado-digital__arquivo"
              onChange={(e) => { setArquivo(e.target.files?.[0] ?? null); setErro(""); }}
            />
          </div>
          <label className="certificado-digital__rotulo" htmlFor="certificado-senha">Senha do certificado</label>
          <input
            id="certificado-senha" type="password" autoComplete="off" value={senha}
            onChange={(e) => { setSenha(e.target.value); setErro(""); }}
            onKeyDown={(e) => e.key === "Enter" && enviar()}
            className="certificado-digital__campo" placeholder="A senha que veio com o certificado"
          />
          {erro && <div className="certificado-digital__erro" role="alert">{erro}</div>}
          <div className="certificado-digital__acoes">
            {ficha && <button type="button" className="certificado-digital__btn" onClick={() => { setTrocando(false); limparFormulario(); }}>Cancelar</button>}
            <button type="button" className="certificado-digital__btn certificado-digital__btn--principal" onClick={enviar} disabled={!arquivo || !senha || enviando}>
              <LuFileKey size={15} aria-hidden="true" /> {enviando ? "Conferindo o certificado..." : "Enviar certificado"}
            </button>
          </div>
          <details className="certificado-digital__dica">
            <summary><LuChevronDown size={14} aria-hidden="true" /> Só tem o certificado instalado no computador?</summary>
            <ol>
              <li>No Windows, aperte a tecla Windows, digite <strong>certmgr.msc</strong> e aperte Enter.</li>
              <li>Abra <strong>Pessoal</strong>, depois <strong>Certificados</strong>, e clique com o botão direito no certificado da empresa.</li>
              <li>Escolha <strong>Todas as tarefas</strong>, <strong>Exportar</strong>, e marque <strong>Sim, exportar a chave privada</strong>.</li>
              <li>Crie uma senha, salve o arquivo .pfx e envie aqui com essa senha.</li>
            </ol>
            <p>Se a opção de exportar a chave privada estiver apagada, o certificado foi instalado sem permitir exportação. Use o arquivo original que a certificadora enviou.</p>
          </details>
        </div>
      )}

      {ficha && podeEditar && !trocando && (
        <div className="certificado-digital__conexao">
          <div className="certificado-digital__conexao-topo">
            <LuPlugZap size={16} aria-hidden="true" />
            <span className="certificado-digital__rotulo">Conexão com a Sefaz</span>
          </div>
          <p className="certificado-digital__ajuda">
            Antes da primeira venda com nota, confira se o sistema consegue falar com a Sefaz usando este certificado.
            O teste não emite nota.
          </p>
          <div className="certificado-digital__acoes">
            <button
              type="button" className="certificado-digital__btn certificado-digital__btn--principal"
              onClick={testarConexao} disabled={testando || enviando} aria-busy={testando}
            >
              <LuPlugZap size={15} aria-hidden="true" /> {testando ? "Testando a conexão..." : "Testar conexão com a Sefaz"}
            </button>
          </div>
          {testando && (
            <p className="certificado-digital__ajuda" role="status">Falando com a Sefaz. Pode levar alguns segundos.</p>
          )}
          {teste && (
            <div
              className={`certificado-digital__teste certificado-digital__teste--${teste.tom}`}
              role={teste.tom === "erro" ? "alert" : "status"}
            >
              {teste.mensagem}
            </div>
          )}
        </div>
      )}

      {ficha && (
        <div className="certificado-digital__csc">
          <div className="certificado-digital__csc-topo">
            <LuKeyRound size={16} aria-hidden="true" />
            <span className="certificado-digital__rotulo">Senha do CSC</span>
            <span className={`certificado-digital__selo certificado-digital__selo--${ficha.tem_csc ? "valido" : "vence_logo"}`}>
              {ficha.tem_csc ? "Informada" : "Falta informar"}
            </span>
          </div>
          <p className="certificado-digital__ajuda">O código de segurança que a Sefaz dá para o QR Code da nota. O ID dele vai na Configuração fiscal, logo abaixo.</p>
          {podeEditar && (
            <div className="certificado-digital__linha-csc">
              <input
                type="password" autoComplete="off" value={csc} aria-label="Senha do CSC"
                onChange={(e) => { setCsc(e.target.value); setErro(""); }}
                className="certificado-digital__campo" placeholder={ficha.tem_csc ? "Digite para trocar a senha do CSC" : "Cole aqui a senha do CSC"}
              />
              <button type="button" className="certificado-digital__btn certificado-digital__btn--principal" onClick={salvarCsc} disabled={!csc.trim() || enviando}>
                Salvar
              </button>
            </div>
          )}
          {!mostrarFormulario && erro && <div className="certificado-digital__erro" role="alert">{erro}</div>}
        </div>
      )}
    </section>
  );
}
