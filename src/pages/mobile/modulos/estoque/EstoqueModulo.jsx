import { useMemo, useState } from "react";
import {
  LuArrowLeft,
  LuSearch,
  LuPackageSearch,
  LuClipboardList,
  LuTriangleAlert,
  LuCircleAlert,
  LuCircleCheck,
  LuCircleX,
  LuMinus,
  LuLockOpen,
} from "react-icons/lu";
import { useSessao, useCatalogo } from "@/context/AppContext";
import { useLiberacaoEstoque } from "@/features/estoque/hooks/useLiberacaoEstoque";
import { LIBERACAO_VENCIDA } from "@/features/estoque/regras/liberacaoEstoque";
import LiberacaoDaContagem from "./LiberacaoDaContagem";
import { labelEstoque, fmtQtd } from "@/utils/conversaoUnidades";
import { normalizarTexto } from "@/features/importacao/regras/planilha";
import { controlaEstoque, situacaoDoSaldo, MINIMO_PADRAO } from "@/features/estoque/regras/estoqueSituacao";
import { lerQuantidade } from "@/features/estoque/regras/quantidade";
import "../modulos.css";
import "./EstoqueModulo.css";

const MINIMO_FALLBACK = MINIMO_PADRAO; // mesmo mínimo do PDV e da EstoqueView

/**
 * EstoqueModulo — tela "Estoque" do hub mobile (Palm).
 *
 * Dados: mesma fonte que a view desktop (src/features/estoque/desktop/EstoqueView.jsx) —
 * `products` (nome, categoria, unidade_estoque, codigo_barras) + `estoque`
 * (produto_id → quantidade) + `estoqueMinimos` (produto_id → minimo), todos
 * já carregados pelo AppContext (bootstrap com `select` de campos específicos,
 * nunca `select *`).
 *
 * Contagem: escreve o ajuste chamando `updateEstoque(productId, novaQtd)` do
 * AppContext, o MESMO caminho do ajuste do saldo na view desktop, que grava
 * pela ajustar_estoque com a liberação no prazo.
 *
 * Liberação (TD036, terceira parte, rodada 209): Iniciar contagem pede a senha
 * de um gerente ou admin antes de abrir os campos, conferida no banco
 * (liberar_estoque), a mesma liberação do computador. Ela dura a contagem:
 * acaba ao gravar, ao cancelar, ao sair da tela ou depois de 15 minutos sem
 * gravar. Vencida no meio, Confirmar e gravar pede a senha de novo e grava o
 * que faltou, sem perder o que foi contado.
 */

// Recusas da gravação que têm frase própria; o resto é o recado de conexão.
const RECUSAS_COM_FRASE = ["sem_conexao", "mensalidade_atrasada", "recusado", "resposta_inesperada", "senha_nao_verificada"];

// A leitura de "controla estoque" (e a de ruptura/estoque baixo) mora em
// src/features/estoque/regras/estoqueSituacao.js — PDV, Estoque desktop e este módulo usam a MESMA.
// Reexportado para não quebrar quem já importava daqui.
export { controlaEstoque };

// A situação vem da regra única (`situacaoDoSaldo`); aqui só o nome que esta
// tela usa para cada uma.
const NOME_NESTA_TELA = { sem_estoque: "ruptura", nao_controlado: "nao_controla" };

function situacaoDoItem(quantidade, minimo, controlado = true) {
  const situacao = situacaoDoSaldo(quantidade, minimo, controlado);
  return NOME_NESTA_TELA[situacao] ?? situacao;
}

// Quem não controla estoque desce para o fim da lista: não é problema para
// resolver hoje, mas continua contável (contar cria a linha de estoque).
const PRIORIDADE = { ruptura: 0, baixo: 1, ok: 2, nao_controla: 3 };

/** Alerta primeiro; dentro do mesmo grupo, ordem alfabética. */
const compararItens = (a, b) => {
  const dif = PRIORIDADE[a.situacao] - PRIORIDADE[b.situacao];
  if (dif !== 0) return dif;
  return a.nome.localeCompare(b.nome, "pt-BR");
};


export default function EstoqueModulo({ onVoltar }) {
  const { loading } = useSessao();
  const { products, estoque, estoqueMinimos, updateEstoque } = useCatalogo();

  const [busca, setBusca] = useState("");
  const [modo, setModo] = useState("lista"); // "lista" | "contagem" | "revisao"
  const [contagemValores, setContagemValores] = useState({}); // { [produtoId]: string digitado }
  const [salvando, setSalvando] = useState(false);
  const [erroGravacao, setErroGravacao] = useState(null);
  const [sucesso, setSucesso] = useState(null); // { qtd: number } | null
  // O passo da senha: null, ou para onde voltar depois de liberar
  // ("contagem" ao iniciar, "revisao" quando a liberação venceu na gravação).
  const [pedindoSenha, setPedindoSenha] = useState(null);
  // Por que a senha está sendo pedida de novo (a liberação venceu).
  const [avisoSenha, setAvisoSenha] = useState(null);
  const liberacao = useLiberacaoEstoque({ aoVencer: setAvisoSenha });
  /**
   * Foto do saldo do sistema no instante em que a contagem começou:
   * `{ [produtoId]: { quantidade, controlado } }`, ou null fora da contagem.
   *
   * Uma contagem física é uma foto — é o que a prateleira tinha na hora em que
   * o operador contou. Antes a diferença era calculada contra o saldo AO VIVO,
   * e um pedido lançado no meio da contagem chegava pelo realtime e mexia no
   * que o operador já tinha revisado: a diferença de "-2" virava "+1" sozinha e
   * a lista se reordenava debaixo do dedo dele. No pior caso a diferença batia
   * exatamente em 0, o item saía da lista de ajustes sem avisar e a tela dizia
   * "Contagem gravada" sem ter gravado aquele item.
   */
  const [fotoSaldo, setFotoSaldo] = useState(null);

  // Lista completa (sem filtro de busca) — base para os números do cabeçalho
  // e para a ordenação "alerta primeiro".
  const itensBase = useMemo(() => {
    return products
      .map((p) => {
        const controlado = controlaEstoque(estoque, p.id);
        const quantidade = estoque[p.id] ?? 0;
        const minimo = estoqueMinimos[p.id] ?? MINIMO_FALLBACK;
        return {
          id: p.id,
          nome: p.name,
          sku: p.codigo_barras || null,
          quantidade,
          controlado,
          minimo,
          unidade: labelEstoque(p),
          situacao: situacaoDoItem(quantidade, minimo, controlado),
        };
      })
      .sort(compararItens);
  }, [products, estoque, estoqueMinimos]);

  const totalItens = itensBase.length;
  // Só é alerta o que precisa de compra. "Não controla estoque" não entra:
  // antes cada prato do cardápio contava um alerta e o número no cabeçalho não
  // servia para nada.
  const alertasCount = itensBase.filter(
    (i) => i.situacao === "ruptura" || i.situacao === "baixo",
  ).length;

  // A lista que o operador tem na mão durante a contagem. Enquanto conta, ela é
  // a FOTO do saldo tirada no início — ver `fotoSaldo`. Fora da contagem é a
  // lista ao vivo.
  const itensContagem = useMemo(() => {
    if (!fotoSaldo) return itensBase;
    return itensBase
      .map((item) => {
        const foto = fotoSaldo[item.id];
        if (!foto) return item; // produto cadastrado depois que a contagem começou
        return {
          ...item,
          quantidade: foto.quantidade,
          controlado: foto.controlado,
          situacao: situacaoDoItem(foto.quantidade, item.minimo, foto.controlado),
        };
      })
      .sort(compararItens);
  }, [itensBase, fotoSaldo]);

  const itensFiltrados = useMemo(() => {
    // Busca sem acento: quem digita "acai" no teclado do celular tem de achar
    // "Açaí". Antes o filtro só baixava a caixa das letras e não achava nada.
    const termo = normalizarTexto(busca);
    if (!termo) return itensContagem;
    return itensContagem.filter(
      (i) =>
        normalizarTexto(i.nome).includes(termo) ||
        (i.sku && normalizarTexto(i.sku).includes(termo)),
    );
  }, [itensContagem, busca]);

  // ── Contagem ──────────────────────────────────────────────────
  const setValorContado = (id, valor) =>
    setContagemValores((prev) => ({ ...prev, [id]: valor }));

  const diffs = useMemo(() => {
    return itensContagem
      .map((item) => {
        const digitado = lerQuantidade(contagemValores[item.id]);
        if (digitado === null) return null;
        const novaQtd = Math.max(0, digitado);
        const diferenca = novaQtd - item.quantidade;
        if (diferenca === 0) return null;
        return { ...item, novaQtd, diferenca };
      })
      .filter(Boolean);
  }, [itensContagem, contagemValores]);

  const comecarContagem = () => {
    setContagemValores({});
    const foto = {};
    for (const item of itensBase) {
      foto[item.id] = { quantidade: item.quantidade, controlado: item.controlado };
    }
    setFotoSaldo(foto);
    setModo("contagem");
  };

  const pedirSenha = (depois) => {
    liberacao.setSenha("");
    liberacao.setSenhaErro("");
    setPedindoSenha(depois);
  };

  // A contagem grava o saldo: antes de contar, a senha de um gerente ou admin.
  const iniciarContagem = () => {
    setSucesso(null);
    setErroGravacao(null);
    if (liberacao.liberado) {
      comecarContagem();
      return;
    }
    setAvisoSenha(null);
    pedirSenha("contagem");
  };

  const liberarContagem = async () => {
    if (!(await liberacao.liberar())) return;
    const depois = pedindoSenha;
    setPedindoSenha(null);
    setAvisoSenha(null);
    // Na revisão, volta para ela com o que falta gravar.
    if (depois === "contagem") comecarContagem();
  };

  const cancelarSenha = () => {
    liberacao.desistir();
    liberacao.setSenha("");
    liberacao.setSenhaErro("");
    setPedindoSenha(null);
  };

  const cancelarContagem = () => {
    setContagemValores({});
    setErroGravacao(null);
    setFotoSaldo(null);
    setModo("lista");
    liberacao.bloquear();
  };

  const irParaRevisao = () => {
    if (diffs.length === 0) return;
    setModo("revisao");
  };

  const voltarParaContagem = () => setModo("contagem");

  const confirmarGravacao = async () => {
    if (salvando || diffs.length === 0) return;
    // A liberação venceu na tela (15 minutos sem gravar): a senha de novo.
    if (!liberacao.liberado) {
      setAvisoSenha((atual) => atual ?? LIBERACAO_VENCIDA);
      pedirSenha("revisao");
      return;
    }
    setSalvando(true);
    setErroGravacao(null);

    const falhas = [];
    let venceu = false;
    let recusa = null;
    // Sair da tela no meio não apaga a liberação antes de o laço terminar: o
    // resto da contagem cairia em liberação vencida (revisão de segurança da
    // rodada 209).
    await liberacao.enquantoGrava(async () => {
      for (const item of diffs) {
        // Vencida no banco, o resto nem é tentado: fica para depois da senha.
        if (venceu) {
          falhas.push(item);
          continue;
        }
        const { error } = await updateEstoque(item.id, item.novaQtd);
        if (!error) {
          liberacao.renovar();
          continue;
        }
        falhas.push(item);
        if (error.code === "liberacao_vencida") venceu = true;
        else if (!recusa && RECUSAS_COM_FRASE.includes(error.code) && error.message) recusa = error.message;
      }
    });

    setSalvando(false);

    if (falhas.length === 0) {
      setSucesso({ qtd: diffs.length });
      setContagemValores({});
      setFotoSaldo(null);
      setModo("lista");
      // Contagem gravada: a liberação acaba junto.
      liberacao.bloquear();
      return;
    }

    // Mantém na revisão só os itens que falharam, para tentar de novo.
    const idsFalha = new Set(falhas.map((f) => f.id));
    setContagemValores((prev) => {
      const proximo = {};
      for (const id of Object.keys(prev)) {
        if (idsFalha.has(Number(id)) || idsFalha.has(id)) proximo[id] = prev[id];
      }
      return proximo;
    });
    if (venceu) {
      liberacao.venceu();
      pedirSenha("revisao");
      return;
    }
    setErroGravacao(
      recusa ??
        `Não foi possível gravar ${falhas.length} ${falhas.length === 1 ? "item" : "itens"}: ${falhas
          .map((f) => f.nome)
          .join(", ")}. Confira a conexão e tente de novo.`,
    );
  };

  // ── Render ────────────────────────────────────────────────────
  return (
    <div className={`mod-tela mod-tela--comRodape estoque-modulo`}>
      <div className="mod-header">
        <div className="mod-header__textos">
          <h1 className="mod-header__titulo">Estoque</h1>
          <p className="mod-header__subtitulo">
            {totalItens} {totalItens === 1 ? "item" : "itens"} · {alertasCount}{" "}
            {alertasCount === 1 ? "alerta" : "alertas"}
          </p>
        </div>
        {/* Parada enquanto grava, como o Voltar do rodapé: sair no meio
            deixaria a contagem gravada pela metade. */}
        <button
          type="button"
          className="mod-header__voltar"
          onClick={onVoltar}
          disabled={salvando}
          aria-label="Voltar"
        >
          <LuArrowLeft aria-hidden="true" />
        </button>
      </div>

      {modo !== "revisao" && !pedindoSenha && (
        <label className="mod-busca">
          <LuSearch aria-hidden="true" />
          <input
            type="text"
            inputMode="search"
            placeholder="Buscar item ou SKU…"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </label>
      )}

      {sucesso && (
        <div className="estoque-modulo__sucesso">
          <LuCircleCheck aria-hidden="true" />
          <span>
            Contagem gravada: {sucesso.qtd}{" "}
            {sucesso.qtd === 1 ? "item ajustado" : "itens ajustados"}.
          </span>
        </div>
      )}

      {erroGravacao && (
        <div className="estoque-modulo__erro">
          <LuTriangleAlert aria-hidden="true" />
          <span>{erroGravacao}</span>
        </div>
      )}

      {/* Quem liberou a contagem: o gerente ou admin dono da senha, que o banco registra. */}
      {liberacao.liberado && modo !== "lista" && !pedindoSenha && (
        <p className="estoque-modulo__liberado">
          <LuLockOpen aria-hidden="true" />
          {liberacao.autorizadoPor ? `Liberado por ${liberacao.autorizadoPor}` : "Contagem liberada"}
        </p>
      )}

      {pedindoSenha ? (
        <LiberacaoDaContagem
          senha={liberacao.senha}
          setSenha={liberacao.setSenha}
          senhaErro={liberacao.senhaErro}
          setSenhaErro={liberacao.setSenhaErro}
          aviso={avisoSenha}
          onLiberar={liberarContagem}
        />
      ) : loading ? (
        <div className="mod-carregando">Carregando estoque…</div>
      ) : modo === "revisao" ? (
        <RevisaoLista diffs={diffs} />
      ) : itensFiltrados.length === 0 ? (
        <div className="mod-vazio">
          <LuPackageSearch aria-hidden="true" />
          <div className="mod-vazio__titulo">Nenhum item encontrado</div>
          <div className="mod-vazio__texto">
            Tente buscar por outro nome ou pelo código do item.
          </div>
        </div>
      ) : (
        <div className="mod-lista">
          {itensFiltrados.map((item) => (
            <CartaoItem
              key={item.id}
              item={item}
              contagemAtiva={modo === "contagem"}
              quantidadeContada={contagemValores[item.id] ?? ""}
              onQuantidadeContada={(v) => setValorContado(item.id, v)}
            />
          ))}
        </div>
      )}

      <div className="mod-rodape">
        {pedindoSenha && (
          <div className="estoque-modulo__botoes">
            <button
              type="button"
              className="mod-botao mod-botao--fantasma"
              onClick={cancelarSenha}
              disabled={liberacao.verificando}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="mod-botao mod-botao--primario"
              onClick={liberarContagem}
              disabled={!liberacao.senha || liberacao.verificando}
            >
              <LuLockOpen aria-hidden="true" />
              {liberacao.verificando ? "Verificando…" : "Liberar"}
            </button>
          </div>
        )}

        {!pedindoSenha && modo === "lista" && (
          <button
            type="button"
            className="mod-botao mod-botao--primario mod-botao--bloco"
            onClick={iniciarContagem}
          >
            <LuClipboardList aria-hidden="true" />
            Iniciar contagem
          </button>
        )}

        {!pedindoSenha && modo === "contagem" && (
          <div className="estoque-modulo__botoes">
            <button
              type="button"
              className="mod-botao mod-botao--fantasma"
              onClick={cancelarContagem}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="mod-botao mod-botao--primario"
              onClick={irParaRevisao}
              disabled={diffs.length === 0}
            >
              Revisar ajustes {diffs.length > 0 ? `(${diffs.length})` : ""}
            </button>
          </div>
        )}

        {!pedindoSenha && modo === "revisao" && (
          <div className="estoque-modulo__botoes">
            <button
              type="button"
              className="mod-botao mod-botao--fantasma"
              onClick={voltarParaContagem}
              disabled={salvando}
            >
              Voltar
            </button>
            <button
              type="button"
              className="mod-botao mod-botao--ok"
              onClick={confirmarGravacao}
              disabled={salvando || diffs.length === 0}
            >
              <LuCircleCheck aria-hidden="true" />
              {salvando ? "Gravando…" : `Confirmar e gravar (${diffs.length})`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Badge({ situacao }) {
  if (situacao === "ruptura") {
    return (
      <span className="mod-badge mod-badge--erro">
        <LuCircleX aria-hidden="true" /> Ruptura
      </span>
    );
  }
  if (situacao === "baixo") {
    return (
      <span className="mod-badge mod-badge--warn">
        <LuCircleAlert aria-hidden="true" /> Baixo
      </span>
    );
  }
  if (situacao === "nao_controla") {
    return (
      <span className="mod-badge mod-badge--neutro">
        <LuMinus aria-hidden="true" /> Não controla
      </span>
    );
  }
  return (
    <span className="mod-badge mod-badge--ok">
      <LuCircleCheck aria-hidden="true" /> Ok
    </span>
  );
}

// A quantidade contada tem nome próprio, e não o "valor" genérico: a guarda do
// campo de dinheiro (src/lib/campoDeDinheiroGuard.test.js) nomeia este campo de
// número pelo value, e "valor" é o nome que um campo de dinheiro teria
// (ajuste 3 da revisão da rodada 330).
function CartaoItem({ item, contagemAtiva, quantidadeContada, onQuantidadeContada }) {
  const corClasse =
    item.situacao === "ruptura"
      ? "estoque-modulo__qtd--erro"
      : item.situacao === "baixo"
        ? "estoque-modulo__qtd--warn"
        : "";

  const cartaoClasse =
    item.situacao === "ruptura"
      ? "mod-cartao mod-cartao--red"
      : item.situacao === "baixo"
        ? "mod-cartao mod-cartao--warn"
        : "mod-cartao";

  const digitado = lerQuantidade(quantidadeContada);
  const diferenca = digitado === null ? null : Math.max(0, digitado) - item.quantidade;

  return (
    <div className={cartaoClasse}>
      <div className="estoque-modulo__linha">
        <div className="estoque-modulo__col estoque-modulo__col--esq">
          <div className="mod-cartao__titulo">{item.nome}</div>
          {item.sku && <div className="estoque-modulo__sku">SKU {item.sku}</div>}
        </div>

        <div className="estoque-modulo__col estoque-modulo__col--dir">
          {!contagemAtiva ? (
            <>
              <div className={`estoque-modulo__qtd ${corClasse}`}>
                {item.controlado ? `${fmtQtd(item.quantidade)} ${item.unidade}` : "—"}
              </div>
              <Badge situacao={item.situacao} />
            </>
          ) : (
            <>
              <div className="estoque-modulo__atual">
                atual: {item.controlado ? `${fmtQtd(item.quantidade)} ${item.unidade}` : "—"}
              </div>
              <div className="estoque-modulo__input-wrap">
                <input
                  type="number"
                  min="0"
                  step="any"
                  inputMode="decimal"
                  placeholder={fmtQtd(item.quantidade)}
                  value={quantidadeContada}
                  onChange={(e) => onQuantidadeContada(e.target.value)}
                  className="estoque-modulo__input"
                  aria-label={`Quantidade contada de ${item.nome}`}
                />
                <span className="estoque-modulo__unidade">{item.unidade}</span>
              </div>
              {/* Sem saldo anterior não existe diferença para mostrar: o que
                  acontece é o produto passar a controlar estoque. */}
              {!item.controlado
                ? digitado !== null &&
                  digitado > 0 && (
                    <div className="estoque-modulo__diff">passa a controlar</div>
                  )
                : diferenca !== null &&
                  diferenca !== 0 && (
                    <div
                      className={
                        diferenca > 0
                          ? "estoque-modulo__diff estoque-modulo__diff--pos"
                          : "estoque-modulo__diff estoque-modulo__diff--neg"
                      }
                    >
                      {diferenca > 0 ? "+" : ""}
                      {fmtQtd(diferenca)} {item.unidade}
                    </div>
                  )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function RevisaoLista({ diffs }) {
  if (diffs.length === 0) {
    return (
      <div className="mod-vazio">
        <LuClipboardList aria-hidden="true" />
        <div className="mod-vazio__titulo">Nenhum ajuste para gravar</div>
        <div className="mod-vazio__texto">
          Volte e digite a quantidade contada de pelo menos um item.
        </div>
      </div>
    );
  }

  return (
    <div className="mod-lista">
      <p className="estoque-modulo__revisaoAjuda">
        Confira antes de gravar, só os itens com diferença aparecem aqui.
      </p>
      {diffs.map((item) => (
        <div key={item.id} className="mod-cartao">
          <div className="mod-cartao__titulo">{item.nome}</div>
          <div className="mod-linha">
            <span>Estoque atual</span>
            <strong>
              {item.controlado ? `${fmtQtd(item.quantidade)} ${item.unidade}` : "—"}
            </strong>
          </div>
          <div className="mod-linha">
            <span>Contado</span>
            <strong>
              {fmtQtd(item.novaQtd)} {item.unidade}
            </strong>
          </div>
          <div className="mod-linha">
            <span>Diferença</span>
            {item.controlado ? (
              <strong
                className={
                  item.diferenca > 0
                    ? "estoque-modulo__diff--pos"
                    : "estoque-modulo__diff--neg"
                }
              >
                {item.diferenca > 0 ? "+" : ""}
                {fmtQtd(item.diferenca)} {item.unidade}
              </strong>
            ) : (
              <strong>passa a controlar estoque</strong>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
