import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { useState } from "react";
import { createPortal } from "react-dom";
import { salvarConfigFiscalDoItem, salvarConfigFiscalEmLote } from "@/features/fiscal/dados/itensFiscal";
import { faltasDoImposto, regimeUsaCsosn, soDigitos, CODIGOS_COM_ST } from "@/features/fiscal/regras/preenchimentoFiscal";
import { LuX, LuCheck, LuTriangleAlert, LuInfo, LuChevronDown, LuChevronUp } from "react-icons/lu";
import Campo from "./FCampo";
import FInp from "./FInp";
import FSel from "./FSel";
import FPct from "./FPct";
import { valorGuardado } from "@/lib/dinheiroDigitado";
import Grid2 from "./Grid2";
import Divider from "./Divider";
import { formularioFiscal, ORIGENS, CSOSN_OPTS, CST_ICMS_OPTS, CST_PIS_COFINS, ABAS_MODAL } from "./apoio";

// Alíquotas do avançado: campo, nome na mensagem e a aba onde ele mora.
const ALIQUOTAS = [
  ["aliquota_icms",     "ICMS",                     "icms"],
  ["reducao_base_icms", "redução de base do ICMS",  "icms"],
  ["aliquota_ipi",      "IPI",                      "ipi"],
  ["aliquota_pis",      "PIS",                      "pis_cofins"],
  ["aliquota_cofins",   "COFINS",                   "pis_cofins"],
  ["aliquota_ibs",      "IBS",                      "reforma"],
  ["aliquota_cbs",      "CBS",                      "reforma"],
  ["aliquota_is",       "IS",                       "reforma"],
];

// Alíquota em %: o número do campo (FPct, rodada 330), ou o que o banco
// devolveu; vazio vira 0, e o que não dá para entender é NaN (não salva).
const pct = (v) => valorGuardado(v, { percentual: true, casas: 4 }) ?? 0;

/**
 * <ModalFiscal>, o imposto de um produto ou de vários de uma vez.
 *
 * Por que é intuitiva (Princípio nº1): à vista ficam só os campos sem os quais
 * a nota não sai (NCM, CFOP, situação do ICMS e, quando é substituição
 * tributária, o CEST), com exemplo certo, só números, e o erro embaixo do
 * campo; o Salvar não grava produto incompleto. A situação do ICMS segue o
 * regime da empresa, então o dono não escolhe regime produto a produto.
 * Alíquotas, PIS, COFINS, IPI e a Reforma ficam em "Mais opções", para quando o
 * contador pedir, e cada aviso diz o que de fato vai na nota hoje. Em lote
 * (F-2), o título diz quantos produtos recebem o imposto e o botão repete o
 * número antes de gravar.
 *
 * @param {{
 *   item?: object, itens?: object[], crt?: number|string|null,
 *   dadosSalvos?: object, modeloDe?: string,
 *   onClose: () => void, onSaved: (ids: number[], payload: object) => void,
 * }} props
 *   itens: mais de um produto vira gravação em lote. modeloDe: nome do produto
 *   de onde veio o imposto inicial do lote.
 */
export default function ModalFiscal({ item, itens, crt = null, dadosSalvos, modeloDe, onClose, onSaved }) {
  const lista = itens?.length ? itens : [item];
  const emLote = lista.length > 1;
  const usaCsosn = regimeUsaCsosn(crt);

  const [form,       setForm]       = useState(() => formularioFiscal(dadosSalvos));
  const [maisOpcoes, setMaisOpcoes] = useState(false);
  const [aba,        setAba]        = useState("icms");
  const [salvando,   setSalvando]   = useState(false);
  const [erros,      setErros]      = useState({});
  const [erro,       setErro]       = useState("");

  const set = (k, v) => {
    setForm(f => ({ ...f, [k]: v }));
    setErros(e => (e[k] || e.icms ? { ...e, [k]: undefined, icms: k === "csosn" || k === "cst_icms" ? undefined : e.icms } : e));
  };

  const codigoIcms = usaCsosn === true ? form.csosn : usaCsosn === false ? form.cst_icms : (form.csosn || form.cst_icms);
  const cestObrigatorio = CODIGOS_COM_ST.has(String(codigoIcms ?? ""));

  const salvar = async () => {
    const novos = {};
    for (const f of faltasDoImposto(form, crt)) novos[f.campo] = f.texto;
    let abaComErro = null;
    for (const [campo, nome, abaCampo] of ALIQUOTAS) {
      const v = pct(form[campo]);
      if (isNaN(v) || v < 0 || v > 100) {
        novos[campo] = `A alíquota de ${nome} vai de 0% a 100%.`;
        abaComErro ??= abaCampo;
      }
    }
    setErros(novos);
    if (Object.keys(novos).length > 0) {
      if (abaComErro) { setMaisOpcoes(true); setAba(abaComErro); }
      setErro("Confira os campos marcados antes de salvar.");
      return;
    }
    setSalvando(true);
    setErro("");
    try {
      const payload = {
        ncm:                   soDigitos(form.ncm) || null,
        cest:                  soDigitos(form.cest) || null,
        cfop:                  soDigitos(form.cfop) || null,
        origem_mercadoria:     form.origem_mercadoria || null,
        csosn:                 form.csosn || null,
        cst_icms:              form.cst_icms || null,
        aliquota_icms:         pct(form.aliquota_icms),
        reducao_base_icms:     pct(form.reducao_base_icms),
        cst_ipi:               String(form.cst_ipi ?? "").trim() || null,
        aliquota_ipi:          pct(form.aliquota_ipi),
        cst_pis:               form.cst_pis || null,
        aliquota_pis:          pct(form.aliquota_pis),
        cst_cofins:            form.cst_cofins || null,
        aliquota_cofins:       pct(form.aliquota_cofins),
        aliquota_ibs:          pct(form.aliquota_ibs),
        aliquota_cbs:          pct(form.aliquota_cbs),
        aliquota_is:           pct(form.aliquota_is),
        observacao_fiscal:     String(form.observacao_fiscal ?? "").trim() || null,
        updated_at:            new Date().toISOString(),
      };
      const ids = lista.map(p => Number(p.id));
      const { error } = emLote
        ? await salvarConfigFiscalEmLote(ids, payload)
        : await salvarConfigFiscalDoItem({ item_id: ids[0], ...payload });
      if (error) throw error;
      onSaved(ids, payload);
      onClose();
    } catch {
      setErro("Não foi possível salvar o imposto. Verifique a conexão e tente de novo.");
    } finally {
      setSalvando(false);
    }
  };

  const nomes = lista.slice(0, 4).map(p => p.name).join(", ");
  const resto = lista.length - 4;
  const titulo = emLote ? `Mesmo imposto para ${lista.length} produtos` : lista[0].name;

  return createPortal(
    <div
      {...fecharAoClicarFora(onClose, !salvando)}
      className="impostos-admin__modal-overlay"
    >
      <div className="impostos-admin__modal" role="dialog" aria-modal="true" aria-label={emLote ? titulo : `Imposto de ${titulo}`}>
        <div className="impostos-admin__modal-header">
          <div className="impostos-admin__modal-topo">
            <div>
              <div className="impostos-admin__modal-titulo">{titulo}</div>
              <div className="impostos-admin__modal-sub">
                {emLote ? `${nomes}${resto > 0 ? ` e mais ${resto}` : ""}` : `${lista[0].category}, imposto na nota fiscal`}
              </div>
            </div>
            <button aria-label="Fechar" onClick={onClose} disabled={salvando} className="impostos-admin__modal-fechar">
              <LuX size={22} />
            </button>
          </div>
        </div>

        <div className="impostos-admin__modal-corpo">
          {emLote && (
            <div className="impostos-admin__aviso impostos-admin__aviso--com-icone impostos-admin__aviso--info">
              <LuInfo size={15} className="impostos-admin__aviso-icone" aria-hidden="true" />
              <span>
                {modeloDe ? `Começa com o imposto de ${modeloDe}. ` : ""}
                Todos os produtos marcados ficam com este imposto, inclusive os que já tinham outro.
              </span>
            </div>
          )}
          {usaCsosn === null && (
            <div className="impostos-admin__aviso impostos-admin__aviso--com-icone impostos-admin__aviso--info">
              <LuInfo size={15} className="impostos-admin__aviso-icone" aria-hidden="true" />
              <span>
                O regime tributário da empresa ainda não está na Configuração fiscal. Até lá, escolha a
                situação do ICMS que o contador indicar.
              </span>
            </div>
          )}

          <Grid2>
            <Campo id="imp-ncm" rotulo="NCM" obrigatorio erro={erros.ncm}
              dica="8 números, sem ponto. Vem na nota de compra do produto ou com o contador.">
              <FInp id="imp-ncm" value={form.ncm} onChange={v => set("ncm", v)} placeholder="21069090"
                maxLength={10} inputMode="numeric" erro={erros.ncm} />
            </Campo>
            <Campo id="imp-cfop" rotulo="CFOP" obrigatorio erro={erros.cfop}
              dica="4 números, começando com 5. O contador diz qual usar.">
              <FInp id="imp-cfop" value={form.cfop} onChange={v => set("cfop", v)} placeholder="5102"
                maxLength={5} inputMode="numeric" erro={erros.cfop} />
            </Campo>
          </Grid2>

          <Grid2>
            {usaCsosn !== false && (
              <Campo id="imp-csosn" rotulo="Situação do ICMS (CSOSN)" obrigatorio={usaCsosn === true}
                erro={erros.csosn ?? erros.icms} dica={usaCsosn === true ? "Para empresa do Simples Nacional." : undefined}>
                <FSel id="imp-csosn" value={form.csosn} onChange={v => set("csosn", v)} opts={CSOSN_OPTS}
                  placeholder="Escolha..." erro={erros.csosn ?? erros.icms} />
              </Campo>
            )}
            {usaCsosn !== true && (
              <Campo id="imp-cst" rotulo="Situação do ICMS (CST)" obrigatorio={usaCsosn === false}
                erro={erros.cst_icms} dica={usaCsosn === false ? "Para empresa fora do Simples." : undefined}>
                <FSel id="imp-cst" value={form.cst_icms} onChange={v => set("cst_icms", v)} opts={CST_ICMS_OPTS}
                  placeholder="Escolha..." erro={erros.cst_icms} />
              </Campo>
            )}
            <Campo id="imp-cest" rotulo="CEST" obrigatorio={cestObrigatorio} erro={erros.cest}
              dica={cestObrigatorio
                ? "Com substituição tributária a nota leva o CEST: 7 números."
                : "Só para produto com substituição tributária, como refrigerante e cerveja."}>
              <FInp id="imp-cest" value={form.cest} onChange={v => set("cest", v)} placeholder="0300700"
                maxLength={9} inputMode="numeric" erro={erros.cest} />
            </Campo>
          </Grid2>

          <button
            type="button"
            className="impostos-admin__mais-opcoes"
            aria-expanded={maisOpcoes}
            onClick={() => setMaisOpcoes(v => !v)}
          >
            {maisOpcoes ? <LuChevronUp size={16} aria-hidden="true" /> : <LuChevronDown size={16} aria-hidden="true" />}
            <span>Mais opções</span>
            <span className="impostos-admin__mais-opcoes-dica">alíquotas, PIS, COFINS, IPI e Reforma, só se o contador pedir</span>
          </button>

          {maisOpcoes && (
            <div className="impostos-admin__avancado">
              <div className="impostos-admin__abas" role="group" aria-label="Partes de Mais opções">
                {ABAS_MODAL.map(a => (
                  <button
                    key={a.id}
                    type="button"
                    aria-pressed={aba === a.id}
                    onClick={() => setAba(a.id)}
                    className={`impostos-admin__aba${aba === a.id ? " impostos-admin__aba--ativa" : ""}`}
                  >
                    {a.label}
                  </button>
                ))}
              </div>

              {aba === "icms" && (
                <>
                  <Campo id="imp-origem" rotulo="Origem da mercadoria">
                    <FSel id="imp-origem" value={form.origem_mercadoria} onChange={v => set("origem_mercadoria", v)} opts={ORIGENS} />
                  </Campo>
                  <Grid2>
                    <Campo id="imp-aliq-icms" rotulo="Alíquota do ICMS" erro={erros.aliquota_icms}>
                      <FPct id="imp-aliq-icms" value={form.aliquota_icms} onChange={v => set("aliquota_icms", v)} />
                    </Campo>
                    <Campo id="imp-reducao" rotulo="Redução da base de cálculo" erro={erros.reducao_base_icms}>
                      <FPct id="imp-reducao" value={form.reducao_base_icms} onChange={v => set("reducao_base_icms", v)} />
                    </Campo>
                  </Grid2>
                  <div className="impostos-admin__aviso impostos-admin__aviso--destaque">
                    {usaCsosn === true
                      ? "No Simples Nacional o ICMS é pago na guia do Simples. A alíquota só vai na nota com o CSOSN 101, que dá crédito a quem compra."
                      : "A alíquota e a redução vão na nota quando a situação do ICMS pede. Use a tabela do contador."}
                  </div>
                </>
              )}

              {aba === "pis_cofins" && (
                <>
                  <Divider label="PIS" />
                  <Grid2>
                    <Campo id="imp-cst-pis" rotulo="CST do PIS">
                      <FSel id="imp-cst-pis" value={form.cst_pis} onChange={v => set("cst_pis", v)} opts={CST_PIS_COFINS} placeholder="Escolha..." />
                    </Campo>
                    <Campo id="imp-aliq-pis" rotulo="Alíquota do PIS" erro={erros.aliquota_pis}>
                      <FPct id="imp-aliq-pis" value={form.aliquota_pis} onChange={v => set("aliquota_pis", v)} />
                    </Campo>
                  </Grid2>
                  <Divider label="COFINS" />
                  <Grid2>
                    <Campo id="imp-cst-cofins" rotulo="CST da COFINS">
                      <FSel id="imp-cst-cofins" value={form.cst_cofins} onChange={v => set("cst_cofins", v)} opts={CST_PIS_COFINS} placeholder="Escolha..." />
                    </Campo>
                    <Campo id="imp-aliq-cofins" rotulo="Alíquota da COFINS" erro={erros.aliquota_cofins}>
                      <FPct id="imp-aliq-cofins" value={form.aliquota_cofins} onChange={v => set("aliquota_cofins", v)} />
                    </Campo>
                  </Grid2>
                  <div className="impostos-admin__aviso impostos-admin__aviso--destaque">
                    Sem CST escolhido, a nota usa o padrão do sistema. Confirme com o contador qual usar.
                  </div>
                </>
              )}

              {aba === "ipi" && (
                <>
                  <Grid2>
                    <Campo id="imp-cst-ipi" rotulo="CST do IPI">
                      <FInp id="imp-cst-ipi" value={form.cst_ipi} onChange={v => set("cst_ipi", v)} placeholder="Ex.: 53" maxLength={4} inputMode="numeric" />
                    </Campo>
                    <Campo id="imp-aliq-ipi" rotulo="Alíquota do IPI" erro={erros.aliquota_ipi}>
                      <FPct id="imp-aliq-ipi" value={form.aliquota_ipi} onChange={v => set("aliquota_ipi", v)} />
                    </Campo>
                  </Grid2>
                  <div className="impostos-admin__aviso impostos-admin__aviso--destaque">
                    O IPI não vai na nota do consumidor. Guarde aqui só se o contador pedir.
                  </div>
                </>
              )}

              {aba === "reforma" && (
                <>
                  <div className="impostos-admin__aviso impostos-admin__aviso--com-icone impostos-admin__aviso--info">
                    <LuInfo size={15} className="impostos-admin__aviso-icone" aria-hidden="true" />
                    <span>
                      Hoje a nota ainda não leva IBS, CBS nem Imposto Seletivo. O que você guardar aqui fica para
                      quando o sistema passar a mandar esses campos, conforme o contador orientar. Enquanto isso,
                      a nota segue com o ICMS, o PIS e a COFINS.
                    </span>
                  </div>
                  <Campo id="imp-ibs" rotulo="Alíquota do IBS" erro={erros.aliquota_ibs}>
                    <FPct id="imp-ibs" value={form.aliquota_ibs} onChange={v => set("aliquota_ibs", v)} />
                  </Campo>
                  <Campo id="imp-cbs" rotulo="Alíquota da CBS" erro={erros.aliquota_cbs}>
                    <FPct id="imp-cbs" value={form.aliquota_cbs} onChange={v => set("aliquota_cbs", v)} />
                  </Campo>
                  <Campo id="imp-is" rotulo="Alíquota do IS (Imposto Seletivo)" erro={erros.aliquota_is}
                    dica="Para bebida alcoólica, cigarro e parecidos.">
                    <FPct id="imp-is" value={form.aliquota_is} onChange={v => set("aliquota_is", v)} />
                  </Campo>
                </>
              )}

              {aba === "observacao" && (
                <Campo id="imp-obs" rotulo="Observação" dica="Só para consulta interna. Não sai na nota.">
                  <textarea
                    id="imp-obs"
                    value={form.observacao_fiscal ?? ""}
                    onChange={e => set("observacao_fiscal", e.target.value)}
                    rows={3}
                    className="impostos-admin__textarea"
                  />
                </Campo>
              )}
            </div>
          )}
        </div>

        <div className="impostos-admin__modal-footer">
          {erro && (
            <div className="impostos-admin__erro" role="alert">
              <LuTriangleAlert size={14} className="impostos-admin__erro-icone" /> {erro}
            </div>
          )}
          <div className="impostos-admin__modal-botoes">
            <button onClick={onClose} disabled={salvando} className="impostos-admin__btn-cancelar">
              Cancelar
            </button>
            <button onClick={salvar} disabled={salvando} className="impostos-admin__btn-salvar">
              {salvando
                ? "Salvando..."
                : <><LuCheck size={15} /> {emLote ? `Aplicar aos ${lista.length} produtos` : "Salvar imposto"}</>}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
