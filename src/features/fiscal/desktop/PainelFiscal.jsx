import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import {
  LuShieldCheck, LuLoaderCircle, LuTriangleAlert, LuLock, LuInfo,
  LuRotateCw, LuCircleCheck, LuSave, LuListChecks, LuCircle,
} from "react-icons/lu";
import { buscarConfigFiscal, salvarConfigFiscal } from "@/features/fiscal/dados/fiscalConfigRepo";
import { listarResumoFiscalDosItens } from "@/features/fiscal/dados/itensFiscal";
import { esquecerEmissaoFiscal } from "@/features/fiscal/dados/fiscal";
import { validarConfigFiscal, oQueFaltaParaEmitir, passoDoEmissor } from "@/features/fiscal/regras/validarConfigFiscal";
import {
  passosDaEmissao, certificadoDaFicha, contarProdutosComImposto,
  emissaoLigadaDeVerdade, oQueImpedeLigar, AVISO_DELIVERY,
} from "@/features/fiscal/regras/preenchimentoFiscal";
import { enderecosAoTrocarAmbiente } from "@/features/fiscal/regras/enderecosSefaz";
import InutilizarNumeracao from "./InutilizarNumeracao";
import CertificadoDigital from "./CertificadoDigital";
import EmissorDeNotas from "./EmissorDeNotas";
import TutorialFiscal from "./TutorialFiscal";
import { useSessao, useCatalogo } from "@/context/AppContext";
import "./PainelFiscal.css";

/**
 * <PainelFiscal> — onboarding fiscal do estabelecimento (Leva 13): a tela
 * onde o gestor cadastra CNPJ, IE, endereço, série, ambiente e os endpoints
 * públicos da SEFAZ que fazem a NFC-e ser emitida com a identidade DELE.
 *
 * Por que é intuitiva (Princípio nº1): campos agrupados em seções com nome do
 * dia a dia (Identidade / Endereço / Emissão / Endpoints), nada de jargão cru
 * ("Ambiente: Produção / Homologação (teste)", não "tpAmb"). Prevenção de erro
 * > mensagem: valida inline (erro sob cada campo) e o botão Salvar fica
 * desabilitado enquanto houver erro; ligar Produção — a ação que passa a
 * emitir nota REAL — pede confirmação explícita. TODOS os estados ficam
 * visíveis: carregando, salvando, sucesso (✓) e erro (com "tentar de novo").
 * No topo, a área Certificado digital (CertificadoDigital.jsx) recebe o A1 e
 * a senha do CSC: eles vão direto para a Edge Function, que confere o CNPJ e
 * guarda no cofre do estabelecimento.
 *
 * O DONO NÃO PREENCHE O FORMULÁRIO (pedido do dono, 2026-12-03: "o
 * proprietário do estabelecimento nunca vai preencher tudo isso"). Ao receber
 * o certificado, o servidor preenche CNPJ, razão social, endereço, regime e os
 * endereços da Sefaz (preenchimentoFiscal.js, enderecosSefaz.js). A tela mostra
 * no topo o quadro "Situação da nota fiscal", que pede só a
 * Inscrição Estadual e o CSC. O resto fica recolhido em "Conferir os dados
 * preenchidos", e os endereços da Sefaz dentro dele, em "Avançado".
 *
 * Raio-x da nota, frente 3: o quadro conta quantos produtos já têm imposto,
 * trata certificado vencido ou vencendo como Falta e só diz "ligada" quando a
 * emissão está ligada e o certificado vale (decisão 054). A chave "Emissão
 * fiscal ativa" fica travada, com o motivo escrito embaixo, enquanto faltar
 * certificado válido ou configuração (prevenção de erro > mensagem de erro). A
 * confirmação de Produção lembra o CSC de produção, a numeração e a série.
 *
 * FRONTEIRA DE SEGREDO: este formulário só toca dado NÃO-secreto (via
 * fiscalConfigRepo, que tem allow-list). O certificado e o valor do CSC nunca
 * passam por ele nem voltam para o navegador. O `csc_id` aqui é só o
 * identificador (vai em claro no QR).
 */

const CAMPOS_IDENTIDADE = [
  { chave: "cnpj", label: "CNPJ", placeholder: "00.000.000/0000-00", inputMode: "numeric" },
  { chave: "ie", label: "Inscrição Estadual (IE)", hint: "Só números." },
  { chave: "im", label: "Inscrição Municipal", opcional: true },
  { chave: "razao_social", label: "Razão social" },
  { chave: "nome_fantasia", label: "Nome fantasia", opcional: true },
];

const CAMPOS_ENDERECO = [
  { chave: "uf", label: "UF", placeholder: "RS", maxLength: 2, estreito: true },
  { chave: "codigo_municipio", label: "Código IBGE do município", hint: "7 dígitos.", inputMode: "numeric", estreito: true },
  { chave: "municipio", label: "Município" },
  { chave: "logradouro", label: "Logradouro" },
  { chave: "numero_end", label: "Número", estreito: true },
  { chave: "complemento", label: "Complemento", opcional: true },
  { chave: "bairro", label: "Bairro" },
  { chave: "cep", label: "CEP", placeholder: "00000-000", inputMode: "numeric", estreito: true },
  { chave: "fone", label: "Telefone", opcional: true },
];

const CAMPOS_ENDPOINTS = [
  { chave: "url_autorizacao", label: "URL de autorização (NFeAutorizacao4)" },
  { chave: "url_qrcode", label: "URL de consulta do QR Code" },
  { chave: "url_recepcao_evento", label: "URL de recepção de evento (cancelamento)" },
  { chave: "url_inutilizacao", label: "URL de inutilização de numeração" },
];

const REGIMES = [
  { valor: "", label: "Selecione…" },
  { valor: 1, label: "Simples Nacional" },
  { valor: 2, label: "Simples Nacional, excesso de sublimite" },
  { valor: 3, label: "Regime Normal (Lucro Presumido ou Real)" },
  // O MEI (CRT 4, E-16) entra quando o banco aceitar o 4: hoje o CHECK
  // tenant_fiscal_crt_valido (20260731) recusa e o Salvar falharia.
];

// Padrões seguros para o primeiro cadastro (ver migration 20260731): nasce em
// homologação e desligado — ninguém emite nota real por engano.
const PADRAO = { ambiente: 2, serie: 1, ativo: false, crt: "" };

export default function PainelFiscal() {
  const { currentUser } = useSessao();
  const { products } = useCatalogo();
  const [campos, setCampos] = useState(PADRAO);
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga]   = useState(false);
  const [salvando, setSalvando]     = useState(false);
  const [sucesso, setSucesso]       = useState(false);
  const [erroSalvar, setErroSalvar] = useState("");
  const [tocado, setTocado]         = useState({});
  const [tentouSalvar, setTentouSalvar] = useState(false);
  const [confirmarProd, setConfirmarProd] = useState(false);
  const [ficha, setFicha] = useState(undefined);
  // Por onde as notas saem e a situação do cadastro no emissor (rodada 241),
  // contado pelo quadro EmissorDeNotas. undefined: ainda carregando, e o
  // título fica neutro (sem saber se falta o cadastro, não diz "Tudo pronto").
  // `{ erroLeitura: true }`: não deu para ler; `{ semPermissao: true }`: o
  // usuário não pode ler. Nos dois, a situação não diz "Tudo pronto".
  const [emissor, setEmissor] = useState(undefined);
  const [verDados, setVerDados] = useState(false);
  // O quadro "Falta só isso" olha o que está SALVO, não o que está sendo
  // digitado: senão o campo some do quadro na primeira letra.
  const [salvos, setSalvos] = useState(PADRAO);
  // Imposto de cada produto (só o que decide se está pronto). null: não leu,
  // e o passo dos produtos fica fora do quadro em vez de mostrar zero.
  const [impostos, setImpostos] = useState(null);
  const [serieProducao, setSerieProducao] = useState("");

  useEffect(() => {
    let ativo = true;
    (async () => {
      setCarregando(true);
      setErroCarga(false);
      const { data, error } = await buscarConfigFiscal();
      if (!ativo) return;
      if (error) { setErroCarga(true); setCarregando(false); return; }
      if (data) {
        setCampos((prev) => ({ ...prev, ...semNulos(data) }));
        setSalvos((prev) => ({ ...prev, ...semNulos(data) }));
      }
      setCarregando(false);
    })();
    return () => { ativo = false; };
  }, []);

  useEffect(() => {
    let ativo = true;
    Promise.resolve(listarResumoFiscalDosItens()).then((r) => {
      if (!ativo || !r || r.error) return;
      setImpostos(Object.fromEntries((r.data ?? []).map((l) => [l.item_id, l])));
    }).catch(() => {});
    return () => { ativo = false; };
  }, []);

  // Depois do certificado, o servidor preencheu a configuração: relê só os
  // campos que estavam vazios, sem apagar o que a pessoa está digitando.
  const aoSalvarCertificado = async () => {
    const { data } = await buscarConfigFiscal();
    if (!data) return;
    const novos = semNulos(data);
    setSalvos((prev) => ({ ...prev, ...novos }));
    setCampos((prev) => {
      const juntos = { ...prev };
      for (const [k, v] of Object.entries(novos)) {
        if (prev[k] === undefined || prev[k] === "" || prev[k] === null) juntos[k] = v;
      }
      return juntos;
    });
  };

  const produtosFiscais = impostos ? contarProdutosComImposto(products ?? [], impostos, salvos.crt) : undefined;
  const falta = ficha === undefined ? [] : oQueFaltaParaEmitir(salvos, certificadoDaFicha(ficha), emissor, { produtos: produtosFiscais });
  const faltaChaves = new Set(falta.map((f) => f.chave));
  const passos = ficha === undefined ? [] : comPassoDoEmissor(passosDaEmissao(salvos, ficha, { produtos: produtosFiscais }), passoDoEmissor(emissor));
  const tudoPronto = emissor !== undefined && passos.length > 0 && passos.filter((p) => p.chave !== "ativo").every((p) => p.feito);
  const ligada = ficha !== undefined && emissaoLigadaDeVerdade(salvos, ficha);
  // T-8: o que impede ligar a emissão agora, olhando o que está na tela.
  const impedimentos = ficha === undefined ? null : oQueImpedeLigar(campos, ficha);
  const chaveTravada = !campos.ativo && (impedimentos === null || impedimentos.length > 0);

  const { ok, erros } = validarConfigFiscal(campos);

  const alterar = (chave, valor) => {
    setSucesso(false);
    setCampos((c) => ({ ...c, [chave]: valor }));
    setTocado((t) => ({ ...t, [chave]: true }));
  };

  // Mostra o erro de um campo só depois de tocado ou de uma tentativa de salvar
  // — evita um paredão de vermelho no formulário em branco (prevenção de erro).
  const mostrar = (chave) => (tocado[chave] || tentouSalvar) && erros[chave];

  // Ambiente é a ação sensível: Homologação → Produção passa a emitir nota
  // REAL, então pede confirmação antes de aplicar.
  const mudarAmbiente = (valor) => {
    const novo = Number(valor);
    if (novo === 1 && Number(campos.ambiente) === 2) {
      setSerieProducao(String(campos.serie ?? ""));
      setConfirmarProd(true);
      return;
    }
    aplicarAmbiente(novo);
  };
  // Os endereços da Sefaz acompanham o ambiente (teste e produção usam
  // endereços diferentes), menos os que alguém digitou à mão.
  const aplicarAmbiente = (novo) => {
    const enderecos = enderecosAoTrocarAmbiente(campos, novo);
    setSucesso(false);
    setCampos((c) => ({ ...c, ambiente: novo, ...enderecos }));
    setTocado((t) => ({ ...t, ambiente: true }));
  };
  const serieProducaoValida = /^\d{1,3}$/.test(serieProducao.trim()) && Number(serieProducao) >= 1;
  const confirmarProducao = () => {
    if (!serieProducaoValida) return;
    aplicarAmbiente(1);
    if (String(campos.serie) !== serieProducao.trim()) alterar("serie", Number(serieProducao));
    setConfirmarProd(false);
  };

  const handleSalvar = async (e) => {
    e.preventDefault();
    setTentouSalvar(true);
    if (!ok) { setVerDados(true); return; }
    if (salvando) return;
    setSalvando(true);
    setErroSalvar("");
    setSucesso(false);
    const { error } = await salvarConfigFiscal(montarPayload(campos));
    setSalvando(false);
    if (error) { setErroSalvar("Não foi possível salvar. Verifique a conexão e tente de novo."); return; }
    setSalvos(campos);
    esquecerEmissaoFiscal(); // o caixa deste computador vê a emissão nova na hora
    setSucesso(true);
  };

  if (carregando) {
    return (
      <div className="painel-fiscal">
        <div className="painel-fiscal__estado">
          <LuLoaderCircle size={30} className="painel-fiscal__spinner" />
          <p>Carregando a configuração fiscal…</p>
        </div>
      </div>
    );
  }

  if (erroCarga) {
    return (
      <div className="painel-fiscal">
        <div className="painel-fiscal__estado painel-fiscal__estado--erro">
          <LuTriangleAlert size={30} />
          <p>Não foi possível carregar a configuração.</p>
          <button type="button" className="painel-fiscal__retry" onClick={() => window.location.reload()}>
            <LuRotateCw size={15} /> Tentar de novo
          </button>
        </div>
      </div>
    );
  }

  return (
    // Uma área de rolagem só para o formulário e o quadro de inutilizar: com o
    // quadro fora dela, ele ficava preso no pé da tela e espremia o formulário.
    <div className="painel-fiscal__rolagem">
    <form className="painel-fiscal" onSubmit={handleSalvar} noValidate>
      <header className="painel-fiscal__cabecalho">
        <h1 className="painel-fiscal__titulo">
          <LuShieldCheck size={22} /> Configuração fiscal
        </h1>
        <p className="painel-fiscal__subtitulo">
          Envie o certificado digital e o sistema preenche os dados da empresa
          sozinho. Você só informa a Inscrição Estadual e o CSC.
        </p>
      </header>

      {/* Estado de contingência (Leva 14) — só LEITURA, gerido pelo sistema.
          Quando a SEFAZ cai, o sistema passa a emitir offline e liga este
          estado; some sozinho quando a SEFAZ volta. Reforça a intuitividade:
          o gestor entende na hora por que as notas estão "pendentes". */}
      {campos.contingencia_ativa && (
        <div className="painel-fiscal__contingencia" role="status">
          <LuTriangleAlert size={20} className="painel-fiscal__contingencia-icone" />
          <div>
            <strong>SEFAZ em contingência{formatarDesde(campos.contingencia_desde)}.</strong>
            <span>
              As vendas continuam saindo normalmente em contingência offline, os
              cupons são válidos e as notas estão sendo enfileiradas para
              transmissão automática assim que o serviço da SEFAZ voltar.
            </span>
          </div>
        </div>
      )}

      {/* Certificado A1 e senha do CSC do estabelecimento (cofre por tenant).
          Só o dono envia; o servidor confere o CNPJ antes de guardar. */}
      {/* ── Situação da nota fiscal: cada passo, feito ou faltando ── */}
      {ficha !== undefined && (
        <section className="painel-fiscal__falta" aria-labelledby="pf-falta-titulo">
          <h2 id="pf-falta-titulo" className="painel-fiscal__falta-titulo">
            <LuListChecks size={18} aria-hidden="true" />
            {tudoPronto
              ? (ligada ? "Nota fiscal ligada" : "Tudo pronto para emitir")
              : "Situação da nota fiscal"}
          </h2>
          <ul className="painel-fiscal__passos">
            {passos.map((p) => (
              <li key={p.chave} className={`painel-fiscal__passo${p.feito ? " painel-fiscal__passo--feito" : ""}`}>
                {p.feito
                  ? <LuCircleCheck size={18} className="painel-fiscal__passo-icone" aria-hidden="true" />
                  : <LuCircle size={18} className="painel-fiscal__passo-icone" aria-hidden="true" />}
                <span>
                  <strong>{p.rotulo}</strong>
                  <span className="painel-fiscal__passo-situacao">{p.feito ? " Feito." : " Falta."}</span>
                  <span className="painel-fiscal__passo-detalhe">{p.detalhe}</span>
                  {p.chave === "produtos" && !p.feito && (
                    <Link to="/app/admin" className="painel-fiscal__link painel-fiscal__link--passo">
                      Ir para Gestão, Impostos
                    </Link>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <p className="painel-fiscal__aviso-delivery">
            <LuInfo size={15} aria-hidden="true" /> {AVISO_DELIVERY}
          </p>
          {ficha && (faltaChaves.has("ie") || faltaChaves.has("csc")) && (
            <div className="painel-fiscal__grade">
              {faltaChaves.has("ie") && (
                <div className="painel-fiscal__falta-ie">
                  <Campo
                    campo={{ chave: "ie", label: "Inscrição Estadual (IE)", inputMode: "numeric",
                      hint: "Está no cartão de inscrição estadual da empresa, ou pergunte ao contador." }}
                    valor={campos.ie} erro={mostrar("ie")}
                    onChange={(v) => alterar("ie", v)}
                  />
                </div>
              )}
              {faltaChaves.has("csc") && (
                <Campo
                  campo={{ chave: "csc_id", label: "Número do CSC", inputMode: "numeric", estreito: true,
                    hint: "O número curto que a Sefaz mostra junto com o código do CSC, por exemplo 000001. O código vai no campo Senha do CSC, no quadro do certificado, logo abaixo." }}
                  valor={campos.csc_id} erro={mostrar("csc_id")}
                  onChange={(v) => alterar("csc_id", v)}
                />
              )}
            </div>
          )}
          {ficha && (faltaChaves.has("ie") || faltaChaves.has("csc")) && (
            <div className="painel-fiscal__tutoriais">
              {faltaChaves.has("ie") && <TutorialFiscal assunto="ie" uf={salvos.uf} />}
              {faltaChaves.has("csc") && <TutorialFiscal assunto="csc" uf={salvos.uf} />}
            </div>
          )}
          {ficha && (faltaChaves.has("ie") || faltaChaves.has("csc")) && (
            <div className="painel-fiscal__falta-acoes">
              {sucesso && <span className="painel-fiscal__sucesso" role="status"><LuCircleCheck size={17} /> Salvo</span>}
              <button type="submit" className="painel-fiscal__salvar" disabled={salvando}>
                {salvando ? "Salvando…" : "Salvar"}
              </button>
            </div>
          )}
        </section>
      )}

      <CertificadoDigital
        podeEditar={currentUser?.role === "admin"}
        aoMudar={setFicha}
        aoSalvar={aoSalvarCertificado}
      />

      {/* Por onde as notas saem (Direto na Sefaz ou Brasil NFe) e, com o
          emissor, o botão que cadastra a empresa com o que já foi enviado
          acima: certificado, senha do CSC e Inscrição Estadual. */}
      <EmissorDeNotas
        podeEditar={currentUser?.role === "admin"}
        ficha={ficha}
        config={salvos}
        aoMudar={setEmissor}
      />


      {/* ── Emissão ── */}
      <fieldset className="painel-fiscal__secao">
        <legend className="painel-fiscal__legenda">Emissão</legend>
        <div className="painel-fiscal__grade">
          <div className="painel-fiscal__campo painel-fiscal__campo--estreito">
            <label htmlFor="pf-ambiente" className="painel-fiscal__label">Ambiente de emissão</label>
            <select
              id="pf-ambiente" className="painel-fiscal__input"
              value={Number(campos.ambiente)}
              onChange={(e) => mudarAmbiente(e.target.value)}
            >
              <option value={2}>Homologação (teste)</option>
              <option value={1}>Produção</option>
            </select>
            <span className="painel-fiscal__hint">
              Comece em Homologação, com uma série só de teste combinada com o contador. Só passe para
              Produção quando for emitir de verdade.
            </span>
          </div>

          <Campo
            campo={{ chave: "serie", label: "Série da NFC-e", inputMode: "numeric", estreito: true }}
            valor={campos.serie} erro={mostrar("serie")}
            onChange={(v) => alterar("serie", v)}
          />

          {!(ficha && faltaChaves.has("csc")) && <Campo
            campo={{ chave: "csc_id", label: "Número do CSC", inputMode: "numeric", estreito: true,
              hint: "O número curto do CSC, de até 6 números, que vai no QR Code. Não é o código secreto.", opcional: true }}
            valor={campos.csc_id} erro={mostrar("csc_id")}
            onChange={(v) => alterar("csc_id", v)}
          />}

          <div className="painel-fiscal__campo painel-fiscal__campo--switch">
            <label className="painel-fiscal__switch">
              <input
                type="checkbox"
                checked={!!campos.ativo}
                disabled={chaveTravada}
                aria-describedby="pf-ativo-motivo"
                onChange={(e) => alterar("ativo", e.target.checked)}
              />
              <span>Emissão fiscal ativa</span>
            </label>
            {chaveTravada ? (
              <div id="pf-ativo-motivo" className="painel-fiscal__motivo">
                <LuLock size={15} aria-hidden="true" className="painel-fiscal__motivo-icone" />
                {impedimentos === null ? (
                  <span>Para ligar, o sistema precisa conferir o certificado digital. Se demorar, recarregue a página.</span>
                ) : (
                  <span>
                    Para ligar, falta:
                    <ul className="painel-fiscal__motivo-lista">
                      {impedimentos.map((m) => <li key={m}>{m}</li>)}
                    </ul>
                  </span>
                )}
              </div>
            ) : campos.ativo && impedimentos?.length > 0 ? (
              <div id="pf-ativo-motivo" className="painel-fiscal__motivo painel-fiscal__motivo--alerta" role="alert">
                <LuTriangleAlert size={15} aria-hidden="true" className="painel-fiscal__motivo-icone" />
                <span>
                  Ligada, mas a nota não sai enquanto faltar:
                  <ul className="painel-fiscal__motivo-lista">
                    {impedimentos.map((m) => <li key={m}>{m}</li>)}
                  </ul>
                </span>
              </div>
            ) : (
              <span id="pf-ativo-motivo" className="painel-fiscal__hint">
                Ligue só quando tudo estiver configurado, a partir daí as vendas do caixa emitem NFC-e.
              </span>
            )}
          </div>
        </div>
      </fieldset>

      {ficha !== undefined && <details
        className="painel-fiscal__conferir"
        open={verDados || faltaChaves.has("dados") || !ficha}
        onToggle={(e) => setVerDados(e.currentTarget.open)}
      >
        <summary className="painel-fiscal__conferir-resumo">
          {ficha ? "Conferir os dados preenchidos" : "Preencher os dados à mão"}
        </summary>

      {/* ── Identidade ── */}
      <fieldset className="painel-fiscal__secao">
        <legend className="painel-fiscal__legenda">Identidade</legend>
        <div className="painel-fiscal__grade">
          {CAMPOS_IDENTIDADE.filter((f) => !(f.chave === "ie" && ficha && faltaChaves.has("ie"))).map((f) => (
            <Campo
              key={f.chave} campo={f} valor={campos[f.chave]}
              erro={mostrar(f.chave)}
              onChange={(v) => alterar(f.chave, v)}
            />
          ))}
          <div className="painel-fiscal__campo">
            <label htmlFor="pf-crt" className="painel-fiscal__label">Regime tributário</label>
            <select
              id="pf-crt" className="painel-fiscal__input"
              value={campos.crt ?? ""}
              onChange={(e) => alterar("crt", e.target.value)}
            >
              {REGIMES.map((r) => <option key={String(r.valor)} value={r.valor}>{r.label}</option>)}
            </select>
            {mostrar("crt") && <span className="painel-fiscal__erro-campo">{erros.crt}</span>}
          </div>
        </div>
      </fieldset>

      {/* ── Endereço ── */}
      <fieldset className="painel-fiscal__secao">
        <legend className="painel-fiscal__legenda">Endereço do emitente</legend>
        <div className="painel-fiscal__grade">
          {CAMPOS_ENDERECO.map((f) => (
            <Campo
              key={f.chave} campo={f} valor={campos[f.chave]}
              erro={mostrar(f.chave)}
              onChange={(v) => alterar(f.chave, v)}
            />
          ))}
        </div>
      </fieldset>


      {/* ── Endpoints: técnicos, preenchidos pelo sistema ── */}
      <details className="painel-fiscal__avancado">
        <summary className="painel-fiscal__conferir-resumo">Avançado: endereços da Sefaz</summary>
      <fieldset className="painel-fiscal__secao">
        <legend className="painel-fiscal__legenda">Endereços da Sefaz</legend>
        <p className="painel-fiscal__ajuda-secao">
          O sistema preenche estes endereços sozinho, conforme o estado e o
          ambiente. Só mexa aqui se o suporte da Kora pedir.
        </p>
        <div className="painel-fiscal__grade painel-fiscal__grade--largo">
          {CAMPOS_ENDPOINTS.map((f) => (
            <Campo
              key={f.chave} campo={{ ...f, larga: true, inputMode: "url" }} valor={campos[f.chave]}
              erro={mostrar(f.chave)}
              onChange={(v) => alterar(f.chave, v)}
            />
          ))}
        </div>
      </fieldset>
      </details>
      </details>}

      {/* ── Rodapé: feedback + salvar ── */}
      <footer className="painel-fiscal__rodape">
        {sucesso && (
          <span className="painel-fiscal__sucesso" role="status">
            <LuCircleCheck size={17} /> Configuração salva
          </span>
        )}
        {erroSalvar && (
          <span className="painel-fiscal__erro-salvar" role="alert">
            <LuTriangleAlert size={17} /> {erroSalvar}
          </span>
        )}
        <button type="submit" className="painel-fiscal__salvar" disabled={!ok || salvando}>
          {salvando
            ? (<><LuLoaderCircle size={16} className="painel-fiscal__spinner" /> Salvando…</>)
            : (<><LuSave size={16} /> Salvar configuração</>)}
        </button>
      </footer>

      {/* Confirmação da ação sensível: ligar Produção */}
      {confirmarProd && createPortal(
        <div
          className="painel-fiscal__overlay"
          {...fecharAoClicarFora(() => setConfirmarProd(false))}
        >
          <div className="painel-fiscal__modal" role="dialog" aria-modal="true" aria-label="Mudar para Produção">
            <div className="painel-fiscal__modal-icone"><LuTriangleAlert size={22} /></div>
            <h2 className="painel-fiscal__modal-titulo">Mudar para Produção?</h2>
            <p className="painel-fiscal__modal-texto">
              Isso passa a emitir <strong>notas fiscais reais</strong> para os seus
              clientes, com valor fiscal. Confirme só quando o estabelecimento
              estiver pronto para emitir de verdade.
            </p>
            <p className="painel-fiscal__modal-texto"><strong>Antes de confirmar:</strong></p>
            <ul className="painel-fiscal__modal-lista">
              <li>
                Gere na Sefaz o CSC de produção. Ele é diferente do CSC de teste: troque o Número do CSC
                aqui e a senha do CSC no quadro do certificado.
              </li>
              <li>
                A numeração das notas continua de onde o teste parou, então a primeira nota de verdade
                não sai com o número 1. Pergunte ao contador se os números usados no teste precisam ser
                inutilizados.
              </li>
            </ul>
            <div className="painel-fiscal__campo painel-fiscal__campo--estreito">
              <label htmlFor="pf-serie-producao" className="painel-fiscal__label">Série das notas de verdade</label>
              <input
                id="pf-serie-producao"
                className={`painel-fiscal__input ${serieProducaoValida ? "" : "painel-fiscal__input--erro"}`}
                value={serieProducao}
                inputMode="numeric"
                maxLength={3}
                onChange={(e) => setSerieProducao(e.target.value)}
              />
              <span className="painel-fiscal__hint">
                {serieProducaoValida
                  ? "A série combinada com o contador. Se os testes usaram uma série só de teste, troque aqui."
                  : "A série é um número de 1 a 999."}
              </span>
            </div>
            <div className="painel-fiscal__modal-acoes">
              <button type="button" className="painel-fiscal__modal-cancelar" onClick={() => setConfirmarProd(false)}>
                Continuar em Homologação
              </button>
              <button type="button" className="painel-fiscal__modal-confirmar" onClick={confirmarProducao} disabled={!serieProducaoValida}>
                Sim, usar Produção
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </form>

    {/* Inutilização de numeração — ação fiscal rara e deliberada de gestor,
        que usa a mesma série já configurada acima. Seção separada e com tom de
        aviso: é sobre números NÃO emitidos, não pertence ao histórico de notas
        nem ao fluxo do caixa. */}
    <InutilizarNumeracao serieAtual={campos.serie} />
    </div>
  );
}

/** Põe o passo do emissor de notas antes do "Emissão ligada", o último. */
function comPassoDoEmissor(passos, passo) {
  if (!passo) return passos;
  const i = passos.findIndex((p) => p.chave === "ativo");
  return i < 0 ? [...passos, passo] : [...passos.slice(0, i), passo, ...passos.slice(i)];
}

/** Campo de texto genérico com rótulo, dica e erro sob o campo. */
function Campo({ campo, valor, erro, onChange }) {
  const id = `pf-${campo.chave}`;
  const classe = [
    "painel-fiscal__campo",
    campo.estreito ? "painel-fiscal__campo--estreito" : "",
    campo.larga ? "painel-fiscal__campo--larga" : "",
  ].join(" ").trim();

  return (
    <div className={classe}>
      <label htmlFor={id} className="painel-fiscal__label">
        {campo.label}{campo.opcional && <span className="painel-fiscal__opcional"> (opcional)</span>}
      </label>
      <input
        id={id}
        className={`painel-fiscal__input ${erro ? "painel-fiscal__input--erro" : ""}`}
        value={valor ?? ""}
        placeholder={campo.placeholder}
        inputMode={campo.inputMode}
        maxLength={campo.maxLength}
        onChange={(e) => onChange(e.target.value)}
      />
      {campo.hint && <span className="painel-fiscal__hint">{campo.hint}</span>}
      {erro && <span className="painel-fiscal__erro-campo">{erro}</span>}
    </div>
  );
}

/** " desde HH:MM" a partir do timestamp de início da contingência (ou ""). */
function formatarDesde(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return ` desde ${hh}:${mm}`;
}

/** Converte null → "" nos campos vindos do banco (inputs controlados). */
function semNulos(data) {
  const out = {};
  for (const [k, v] of Object.entries(data)) out[k] = v == null ? "" : v;
  // ativo é boolean; ambiente/serie numéricos — preserva o tipo se veio nulo.
  if (data.ativo != null) out.ativo = !!data.ativo;
  return out;
}

/** Normaliza tipos antes de enviar ao repositório (o allow-list filtra o resto). */
function montarPayload(c) {
  const texto = (v) => String(v ?? "").trim();
  const digitos = (v) => texto(v).replace(/\D/g, "");
  const ouNull = (v) => (texto(v) === "" ? null : texto(v));
  return {
    cnpj: digitos(c.cnpj),
    ie: texto(c.ie),
    im: ouNull(c.im),
    razao_social: texto(c.razao_social),
    nome_fantasia: ouNull(c.nome_fantasia),
    crt: texto(c.crt) === "" ? null : Number(c.crt),
    uf: texto(c.uf).toUpperCase(),
    codigo_municipio: digitos(c.codigo_municipio),
    municipio: texto(c.municipio),
    logradouro: texto(c.logradouro),
    numero_end: texto(c.numero_end),
    complemento: ouNull(c.complemento),
    bairro: texto(c.bairro),
    cep: digitos(c.cep),
    fone: ouNull(c.fone),
    ambiente: Number(c.ambiente),
    serie: Number(c.serie),
    csc_id: ouNull(c.csc_id),
    ativo: !!c.ativo,
    url_qrcode: ouNull(c.url_qrcode),
    url_autorizacao: ouNull(c.url_autorizacao),
    url_recepcao_evento: ouNull(c.url_recepcao_evento),
    url_inutilizacao: ouNull(c.url_inutilizacao),
  };
}
