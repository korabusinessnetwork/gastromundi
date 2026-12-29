import { useState, useEffect } from "react";
import { LuCheck } from "react-icons/lu";
import { useConfig } from "@/context/AppContext";
import { LIMITE_SANGRIA_PADRAO } from "@/features/caixa/regras/caixaMovimentos";
import { ATENDIMENTOS, PERCENTUAL_TAXA_MAXIMO, rotuloPercentual } from "@/features/pdv/regras/modoPdv";
import { NAO_DEU_PARA_SALVAR } from "@/features/configuracoes/regras/primeirosPassos";
import CampoDinheiro from "@/components/shared/CampoDinheiro";
import { mesmoValor } from "@/lib/dinheiroDigitado";
import "./GeralTab.css";

export default function GeralTab({ sz }) {
  const { taxaServico, setTaxaServico, diasAlertaValidade, setDiasAlertaValidade, limiteSangria, setLimiteSangria, modoPdv, modoPdvConfirmado, configLidaDe, setModoPdv, percentualTaxa, setPercentualTaxa } = useConfig();
  const [saving, setSaving] = useState(false);
  const [dias, setDias] = useState(String(diasAlertaValidade ?? 7));
  const [savingDias, setSavingDias] = useState(false);
  // F005 — o valor é por estabelecimento (decisão 017), nunca cravado na tela.
  // O limite e o percentual são o campo de dinheiro (rodada 330): número, vazio
  // (null) ou NaN (o texto que não dá para entender, com a frase junto do campo).
  const [limite, setLimite] = useState(limiteSangria ?? LIMITE_SANGRIA_PADRAO);
  const [savingLimite, setSavingLimite] = useState(false);

  const [percentual, setPercentual] = useState(percentualTaxa ?? 10);
  const [savingPercentual, setSavingPercentual] = useState(false);
  const [savingModo, setSavingModo] = useState(false);
  const [modoGravou, setModoGravou] = useState(null); // null: ninguém tocou; true ou false: o que o banco respondeu
  // Sem a configuração vinda do banco não se sabe se já foi confirmado.
  const porConfirmar = !!configLidaDe && !modoPdvConfirmado;

  useEffect(() => { setPercentual(percentualTaxa ?? 10); }, [percentualTaxa]);
  useEffect(() => { setDias(String(diasAlertaValidade ?? 7)); }, [diasAlertaValidade]);
  useEffect(() => { setLimite(limiteSangria ?? LIMITE_SANGRIA_PADRAO); }, [limiteSangria]);

  const handleToggle = async () => {
    setSaving(true);
    await setTaxaServico(!taxaServico);
    setSaving(false);
  };

  const escolherModo = async (modo) => {
    // Tocar no modo que ainda é só o padrão é responder, e a resposta vai para o banco.
    if (savingModo || (modo === modoPdv && modoPdvConfirmado)) return;
    setSavingModo(true);
    setModoGravou(null);
    const resultado = await setModoPdv(modo);
    setModoGravou(!resultado?.error);
    setSavingModo(false);
  };

  const handleSalvarPercentual = async () => {
    setSavingPercentual(true);
    await setPercentualTaxa(percentual);
    setSavingPercentual(false);
  };

  const handleSalvarDias = async () => {
    setSavingDias(true);
    await setDiasAlertaValidade(dias);
    setSavingDias(false);
  };

  const handleSalvarLimite = async () => {
    setSavingLimite(true);
    await setLimiteSangria(limite);
    setSavingLimite(false);
  };

  const percentualValido = Number.isFinite(percentual) && percentual > 0 && percentual <= PERCENTUAL_TAXA_MAXIMO;
  const percentualAlterado = !mesmoValor(percentualTaxa ?? 10, percentual);

  const diasNum = Number(dias);
  const diasValido = Number.isFinite(diasNum) && diasNum >= 1 && diasNum <= 365;
  const diasAlterado = String(diasAlertaValidade ?? 7) !== String(dias).trim();

  const limiteValido = Number.isFinite(limite) && limite > 0;
  const limiteAlterado = !mesmoValor(limiteSangria ?? LIMITE_SANGRIA_PADRAO, limite);
  const podeSalvarLimite = limiteValido && limiteAlterado && !savingLimite;

  return (
    <div className="geral-tab" style={{ "--geral-pad": `${sz.pad}px` }}>
      {/* Como a Frente de Caixa trabalha: muda o botão em destaque e se a
          comanda pede mesa. Cada estabelecimento escolhe o seu (decisão 017). */}
      <div className="geral-tab__card geral-tab__card--coluna">
        <div className="geral-tab__texto">
          <div className="geral-tab__titulo" id="geral-modo-pdv">Como é o atendimento</div>
          <div className="geral-tab__ajuda">
            Muda o botão em destaque na Frente de Caixa e se a comanda pede mesa
          </div>
        </div>
        <div className="geral-tab__modos" role="radiogroup" aria-labelledby="geral-modo-pdv">
          {ATENDIMENTOS.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={modoPdv === m.id}
              disabled={savingModo}
              onClick={() => escolherModo(m.id)}
              className={`geral-tab__modo${modoPdv === m.id ? " geral-tab__modo--ativo" : ""}`}
            >
              <span className="geral-tab__modo-nome">{m.nome}</span>
              <span className="geral-tab__modo-ajuda">{m.ajuda}</span>
              {porConfirmar && modoPdv === m.id && <span className="geral-tab__modo-confirmar">Toque para confirmar</span>}
            </button>
          ))}
        </div>
        {modoGravou === true && <div role="status" className="geral-tab__modo-salvo"><LuCheck size={14} aria-hidden="true" /> Salvo</div>}
        {modoGravou === false && <div role="alert" className="geral-tab__modo-falha">{NAO_DEU_PARA_SALVAR}</div>}
      </div>

      <div className="geral-tab__card">
        <div className="geral-tab__texto">
          <div className="geral-tab__titulo">Taxa de serviço</div>
          <div className="geral-tab__ajuda">
            Cobra automaticamente {rotuloPercentual(percentualTaxa)} de taxa de serviço no fechamento
          </div>
          {taxaServico && (
            <CampoDinheiro
              percentual
              valor={percentual}
              onValor={setPercentual}
              aria-label="Percentual da taxa de serviço"
              aria-invalid={percentualValido ? undefined : true}
              className="geral-tab__input-dias geral-tab__campo"
            >
              {(campo, aviso) => (
                <>
                  <div className="geral-tab__linha geral-tab__linha--abaixo">
                    {campo}
                    <span className="geral-tab__label-dias">%</span>
                    <button
                      onClick={handleSalvarPercentual}
                      disabled={savingPercentual || !percentualValido || !percentualAlterado}
                      className="geral-tab__btn-salvar-dias"
                    >
                      {savingPercentual ? "Salvando…" : "Salvar"}
                    </button>
                  </div>
                  {aviso}
                </>
              )}
            </CampoDinheiro>
          )}
        </div>
        <button
          onClick={handleToggle}
          disabled={saving}
          role="switch"
          aria-checked={!!taxaServico}
          aria-label="Cobrar taxa de serviço"
          className={`geral-tab__toggle${taxaServico ? " geral-tab__toggle--ligada" : ""}`}
        >
          <span className="geral-tab__toggle-bolinha" />
        </button>
      </div>

      {/* C1 — janela de alerta de validade */}
      <div className="geral-tab__card">
        <div className="geral-tab__texto">
          <div className="geral-tab__titulo">Alerta de Validade</div>
          <div className="geral-tab__ajuda">
            Avisa no PDV quando um produto está a até esta quantidade de dias de vencer
          </div>
        </div>
        <div className="geral-tab__linha">
          <input
            type="number"
            min="1"
            max="365"
            value={dias}
            onChange={e => setDias(e.target.value)}
            aria-invalid={diasValido ? undefined : true}
            className="geral-tab__input-dias geral-tab__campo"
          />
          <span className="geral-tab__label-dias">dias</span>
          <button
            onClick={handleSalvarDias}
            disabled={savingDias || !diasValido || !diasAlterado}
            className="geral-tab__btn-salvar-dias"
          >
            {savingDias ? "Salvando…" : "Salvar"}
          </button>
        </div>
      </div>

      {/* F005 — limite de retirada sem autorização de gerente */}
      <div className="geral-tab__card">
        <div className="geral-tab__texto">
          <div className="geral-tab__titulo">Retirada sem autorização</div>
          <div className="geral-tab__ajuda">
            Acima deste valor, tirar dinheiro do caixa exige a senha de um gerente
          </div>
        </div>
        <CampoDinheiro
          valor={limite}
          onValor={setLimite}
          aria-label="Limite de retirada sem autorização"
          aria-invalid={limiteValido ? undefined : true}
          className="geral-tab__input-limite geral-tab__campo"
        >
          {(campo, aviso) => (
            <div>
              <div className="geral-tab__linha">
                <span className="geral-tab__label-dias">R$</span>
                {campo}
                <button
                  onClick={handleSalvarLimite}
                  disabled={!podeSalvarLimite}
                  className="geral-tab__btn-salvar-dias"
                >
                  {savingLimite ? "Salvando…" : "Salvar"}
                </button>
              </div>
              {aviso}
            </div>
          )}
        </CampoDinheiro>
      </div>
    </div>
  );
}
