import { useState, useEffect } from "react";
import { useConfig } from "@/context/AppContext";
import { LIMITE_SANGRIA_PADRAO } from "@/features/caixa/regras/caixaMovimentos";
import { PERCENTUAL_TAXA_MAXIMO, rotuloPercentual } from "@/features/pdv/regras/modoPdv";
import QuemUsaOJarvas from "./QuemUsaOJarvas";

export default function GeralTab({ sz }) {
  const { taxaServico, setTaxaServico, diasAlertaValidade, setDiasAlertaValidade, limiteSangria, setLimiteSangria, modoPdv, setModoPdv, percentualTaxa, setPercentualTaxa } = useConfig();
  const [saving, setSaving] = useState(false);
  const [dias, setDias] = useState(String(diasAlertaValidade ?? 7));
  const [savingDias, setSavingDias] = useState(false);
  // F005 — o valor é por estabelecimento (decisão 017), nunca cravado na tela.
  const [limite, setLimite] = useState(String(limiteSangria ?? LIMITE_SANGRIA_PADRAO));
  const [savingLimite, setSavingLimite] = useState(false);

  const [percentual, setPercentual] = useState(String(percentualTaxa ?? 10));
  const [savingPercentual, setSavingPercentual] = useState(false);
  const [savingModo, setSavingModo] = useState(false);

  useEffect(() => { setPercentual(String(percentualTaxa ?? 10)); }, [percentualTaxa]);
  useEffect(() => { setDias(String(diasAlertaValidade ?? 7)); }, [diasAlertaValidade]);
  useEffect(() => { setLimite(String(limiteSangria ?? LIMITE_SANGRIA_PADRAO)); }, [limiteSangria]);

  const handleToggle = async () => {
    setSaving(true);
    await setTaxaServico(!taxaServico);
    setSaving(false);
  };

  const escolherModo = async (modo) => {
    if (modo === modoPdv || savingModo) return;
    setSavingModo(true);
    await setModoPdv(modo);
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

  const percentualNum = Number(String(percentual).replace(",", "."));
  const percentualValido = Number.isFinite(percentualNum) && percentualNum > 0 && percentualNum <= PERCENTUAL_TAXA_MAXIMO;
  const percentualAlterado = String(percentualTaxa ?? 10) !== String(percentual).trim();

  const diasNum = Number(dias);
  const diasValido = Number.isFinite(diasNum) && diasNum >= 1 && diasNum <= 365;
  const diasAlterado = String(diasAlertaValidade ?? 7) !== String(dias).trim();

  const limiteNum = Number(limite);
  const limiteValido = Number.isFinite(limiteNum) && limiteNum > 0;
  const limiteAlterado = String(limiteSangria ?? LIMITE_SANGRIA_PADRAO) !== String(limite).trim();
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
          {[
            { id: "salao",  nome: "Salão, com mesa",       ajuda: "Pede a mesa ao abrir a comanda. Em destaque: Lançar pedido, que manda para a cozinha." },
            { id: "balcao", nome: "Balcão, sem mesa",      ajuda: "A mesa é opcional. Em destaque: Finalizar comanda, que cobra na hora." },
          ].map((m) => (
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
            </button>
          ))}
        </div>
      </div>

      <div className="geral-tab__card">
        <div className="geral-tab__texto">
          <div className="geral-tab__titulo">Taxa de serviço</div>
          <div className="geral-tab__ajuda">
            Cobra automaticamente {rotuloPercentual(percentualTaxa)} de taxa de serviço no fechamento
          </div>
          {taxaServico && (
            <div className="geral-tab__linha geral-tab__linha--abaixo">
              <input
                type="number"
                min="0.5"
                max={PERCENTUAL_TAXA_MAXIMO}
                step="0.5"
                value={percentual}
                onChange={e => setPercentual(e.target.value)}
                aria-label="Percentual da taxa de serviço"
                aria-invalid={percentualValido ? undefined : true}
                className="geral-tab__input-dias geral-tab__campo"
              />
              <span className="geral-tab__label-dias">%</span>
              <button
                onClick={handleSalvarPercentual}
                disabled={savingPercentual || !percentualValido || !percentualAlterado}
                className="geral-tab__btn-salvar-dias"
              >
                {savingPercentual ? "Salvando…" : "Salvar"}
              </button>
            </div>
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
        <div className="geral-tab__linha">
          <span className="geral-tab__label-dias">R$</span>
          <input
            type="number"
            min="1"
            step="0.01"
            value={limite}
            onChange={e => setLimite(e.target.value)}
            aria-label="Limite de retirada sem autorização"
            aria-invalid={limiteValido ? undefined : true}
            className="geral-tab__input-limite geral-tab__campo"
          />
          <button
            onClick={handleSalvarLimite}
            disabled={!podeSalvarLimite}
            className="geral-tab__btn-salvar-dias"
          >
            {savingLimite ? "Salvando…" : "Salvar"}
          </button>
        </div>
      </div>

      {/* 20270227: toda a equipe ou só a gerência com o Jarvas, escolha do
          estabelecimento; só aparece no plano que tem o Jarvas. */}
      <QuemUsaOJarvas />
    </div>
  );
}
