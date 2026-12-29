import { useEffect, useRef, useState } from "react";
import { LuBanknote, LuCheck } from "react-icons/lu";
import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { validarMovimento, exigeAutorizacao, limiteSangriaValido, lerValor, fraseDoJaRetirado, MOTIVO_MAX } from "@/features/caixa/regras/caixaMovimentos";
import { RECUSAS_DA_SENHA_NO_MOVIMENTO, MOVIMENTO_NAO_REGISTRADO, senhaNecessaria } from "@/features/caixa/regras/movimentoNoBanco";
import { useSessao } from "@/context/AppContext";
import { round2 } from "@/features/caixa/regras/vendas";
import { montarComprovanteMovimento } from "@/features/impressao/dados/impressao";
import ImprimirComprovanteCaixa from "./ImprimirComprovanteCaixa";
import CampoDinheiro from "@/components/shared/CampoDinheiro";
import "./MovimentoCaixaModal.css";

import { formatarReais } from "@/lib/dinheiro";
const fmtR = (v) => formatarReais(v || 0);

/**
 * Sangria e suprimento (F005) — a única tela onde dinheiro sai da gaveta no
 * meio do turno com registro.
 *
 * Por que é intuitiva: a primeira coisa na tela são dois botões grandes que
 * dizem o que vai acontecer com o dinheiro ("Retirar" / "Colocar"), não o
 * jargão sozinho; logo abaixo, em destaque, quanto tem na gaveta AGORA — que
 * é a pergunta que o operador faria antes de retirar. O botão de confirmar
 * fica desabilitado com o motivo escrito ao lado enquanto falta algo, então
 * não existe caminho para errar e só descobrir depois (Princípio nº 1).
 *
 * Retirada acima do limite (TD036, segunda parte, rodada 208): um campo só,
 * a senha de um gerente ou admin, para qualquer cargo. Não há lista para
 * escolher o gerente: o banco descobre o dono da senha e guarda o nome dele,
 * que aparece no sucesso e no comprovante. A recusa da senha volta para o
 * próprio campo da senha, onde o olho já está.
 *
 * Limite pela soma do caixa aberto (TD047, rodada 211): o limite vale para a
 * soma das retiradas sem senha deste caixa, e a janela diz quanto já saiu
 * ("Já saíram R$ 150,00 sem senha neste caixa, o limite é R$ 200,00."), no
 * mesmo lugar onde o quadro da senha aparece quando a soma com esta passa do
 * limite. Assim a pessoa sabe antes de digitar o valor por que a senha vai ser
 * pedida. Se o banco achar mais (outro aparelho retirou), a recusa dele abre o
 * quadro da senha com o número dele, anunciado como alerta e com o foco já no
 * campo da senha, a próxima coisa a fazer.
 */
export default function MovimentoCaixaModal({
  disponivel = 0,
  limite,
  retiradoSemSenha = 0,
  onConfirm,
  onClose,
}) {
  const { tenant, currentUser } = useSessao();
  const [tipo,    setTipo]    = useState("sangria");
  // Como o campo de dinheiro entrega (rodada 330): número, `null` vazio, NaN ilegível.
  const [valor,   setValor]   = useState(null);
  const [motivo,  setMotivo]  = useState("");
  const [senha,   setSenha]   = useState("");
  const [senhaErro, setSenhaErro] = useState("");
  const [erro,    setErro]    = useState("");
  const [salvando, setSalvando] = useState(false);
  // Passo de sucesso: registrado o movimento, a tela vira o comprovante
  // (com botão de imprimir) em vez de fechar direto — o operador tem o
  // que anexar à gaveta. `null` = ainda no formulário.
  const [registrado, setRegistrado] = useState(null);
  // O limite e o já retirado que o banco usou, quando ele recusou por falta de
  // senha: o limite pode ter mudado em outro aparelho depois que esta tela
  // abriu, e outro aparelho pode ter retirado (TD047). `null` em cada um é
  // "o banco não disse", e vale o que a tela sabe.
  const [doBanco, setDoBanco] = useState(null);
  // O banco pediu a senha para este valor: o quadro fica aberto mesmo que a
  // conta da tela não pedisse. Mudar o valor ou o tipo refaz a conta.
  const [pedidaPeloBanco, setPedidaPeloBanco] = useState(false);
  // Quando é o banco que pede a senha, a pessoa já tinha terminado de
  // preencher e tocado em registrar: o foco vai direto para o campo da senha,
  // a próxima coisa a fazer. Quando é a conta da janela que pede, a pessoa
  // ainda está digitando o valor, e o foco fica onde ela está.
  const campoSenhaRef = useRef(null);
  useEffect(() => {
    if (pedidaPeloBanco) campoSenhaRef.current?.focus();
  }, [pedidaPeloBanco]);

  const limiteEfetivo = limiteSangriaValido(doBanco?.limite ?? limite);
  const jaRetirado = doBanco?.jaRetirado ?? retiradoSemSenha;

  const { ok, erro: motivoBloqueio } = validarMovimento({ tipo, valor, motivo, disponivel });
  // Acima do limite: o CAIXA.md manda pedir autorização, e o dono decidiu que
  // gerente e admin logados também digitam a senha aqui (rodada 208). Desde o
  // TD047, pela soma desta com as que já saíram sem senha neste caixa.
  const precisaSenha = tipo === "sangria"
    && (pedidaPeloBanco || exigeAutorizacao({ tipo, valor: lerValor(valor), limite: limiteEfetivo, jaRetirado }));
  const senhaPronta  = !precisaSenha || senha.trim() !== "";
  const pode = ok && senhaPronta && !salvando;

  const pendencia = !ok
    ? motivoBloqueio
    : (precisaSenha && !senhaPronta ? "Digite a senha de um gerente ou admin para autorizar a retirada." : "");

  const confirmar = async () => {
    if (!pode) return;
    setSalvando(true);
    setErro(""); setSenhaErro("");
    try {
      const v = lerValor(valor);
      // A senha vai junto do movimento: quem confere e diz de quem é a senha
      // é o banco, no mesmo passo da gravação.
      const resultado = await onConfirm({
        tipo,
        valor: v,
        motivo: motivo.trim(),
        senha: precisaSenha ? senha : null,
        disponivel,
      });
      const error = resultado?.error;
      // Erro mantém o modal aberto: o operador precisa saber que o dinheiro
      // NÃO foi registrado — senão a gaveta e o sistema se separam em silêncio.
      if (error) {
        // O banco pediu a senha: abre o quadro da senha com os números dele,
        // e a frase do quadro vira o alerta (sem repetir embaixo do campo).
        if (error.code === "senha_necessaria") {
          const limiteBanco = Number(resultado.limite);
          const jaBanco = resultado.jaRetirado == null ? NaN : Number(resultado.jaRetirado);
          setDoBanco({
            limite: limiteBanco > 0 ? limiteBanco : null,
            jaRetirado: Number.isFinite(jaBanco) && jaBanco >= 0 ? jaBanco : null,
          });
          setPedidaPeloBanco(true);
          return;
        }
        if (RECUSAS_DA_SENHA_NO_MOVIMENTO.includes(error.code)) setSenhaErro(error.message);
        else setErro(error.message || MOVIMENTO_NAO_REGISTRADO);
        return;
      }
      // Sucesso: avança para o comprovante em vez de fechar, com o que o
      // banco gravou (o motivo como ficou e quem autorizou, o dono da senha).
      const movimento = resultado?.movimento;
      const gravado = Number(movimento?.valor ?? v);
      setRegistrado({
        tipo,
        valor: gravado,
        motivo: movimento?.motivo ?? motivo.trim(),
        autorizadoPor: movimento?.autorizado_por ?? null,
        disponivelDepois: round2(tipo === "sangria" ? disponivel - gravado : disponivel + gravado),
      });
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div
      {...fecharAoClicarFora(onClose)}
      className="movimento-caixa"
    >
      <div
        role="dialog"
        aria-label="Movimentar dinheiro do caixa"
        className={`movimento-caixa__caixa movimento-caixa--${tipo}`}
      >
        {registrado ? (
          <>
            {/* Passo de sucesso — registrado, agora o comprovante */}
            <div className="movimento-caixa__sucesso">
              <div className="movimento-caixa__sucesso-icone">
                <LuCheck size={22} aria-hidden="true" />
              </div>
              <div>
                <div className="movimento-caixa__sucesso-titulo">
                  {registrado.tipo === "sangria" ? "Retirada registrada" : "Entrada registrada"}
                </div>
                <div className="movimento-caixa__sucesso-sub">
                  {fmtR(registrado.valor)} · dinheiro na gaveta agora {fmtR(registrado.disponivelDepois)}
                </div>
                {registrado.autorizadoPor && (
                  <div className="movimento-caixa__sucesso-sub">
                    Autorizada por {registrado.autorizadoPor}
                  </div>
                )}
              </div>
            </div>

            <ImprimirComprovanteCaixa
              montarDocumento={(configImpressao) => montarComprovanteMovimento({
                ...registrado,
                autor: currentUser?.name,
                tenant,
                configImpressao,
              })}
            />

            <button
              type="button"
              onClick={onClose}
              className="movimento-caixa__concluir"
            >
              Concluir
            </button>
          </>
        ) : (
        <>
        {/* Header */}
        <div className="movimento-caixa__topo">
          <div className="movimento-caixa__icone-header">
            <LuBanknote size={22} aria-hidden="true" />
          </div>
          <div>
            <div className="movimento-caixa__titulo">
              Movimentar dinheiro do caixa
            </div>
            <div className="movimento-caixa__subtitulo">
              Fica registrado com seu nome e o motivo
            </div>
          </div>
        </div>

        {/* Escolha do tipo — a primeira decisão, em alvo grande de toque */}
        <div className="movimento-caixa__tipos">
          {[
            { id: "sangria",    titulo: "Retirar",  ajuda: "Sangria, levar ao cofre" },
            { id: "suprimento", titulo: "Colocar",  ajuda: "Suprimento, troco"       },
          ].map(op => {
            const ativo = tipo === op.id;
            return (
              <button
                key={op.id}
                type="button"
                aria-pressed={ativo}
                onClick={() => { setTipo(op.id); setErro(""); setSenhaErro(""); setPedidaPeloBanco(false); }}
                className={`movimento-caixa__tipo movimento-caixa--${op.id}${ativo ? " movimento-caixa__tipo--ativo" : ""}`}
              >
                <div className="movimento-caixa__tipo-titulo">{op.titulo}</div>
                <div className="movimento-caixa__tipo-ajuda">{op.ajuda}</div>
              </button>
            );
          })}
        </div>

        {/* A pergunta que o operador faria antes de retirar */}
        <div
          className="movimento-caixa__disponivel"
        >
          <span className="movimento-caixa__apagado">Dinheiro na gaveta agora</span>
          <strong className="movimento-caixa__disponivel-valor">{fmtR(disponivel)}</strong>
        </div>

        {/* Valor */}
        <div>
          <div className="movimento-caixa__label">
            Valor (R$)
          </div>
          <CampoDinheiro
            className="movimento-caixa__input"
            autoFocus
            valor={valor}
            onValor={v => { setValor(v); setErro(""); setPedidaPeloBanco(false); }}
            placeholder="0,00"
            aria-label="Valor do movimento"
          >
            {(campo, aviso) => (
              <>
                <div className="movimento-caixa__campo">
                  <span className="movimento-caixa__simbolo-moeda">
                    R$
                  </span>
                  {campo}
                </div>
                {aviso}
              </>
            )}
          </CampoDinheiro>
        </div>

        {/* Motivo — obrigatório, é o que a conferência lê depois */}
        <div>
          <div className="movimento-caixa__label">
            Motivo
          </div>
          <textarea
            className="movimento-caixa__textarea"
            value={motivo}
            onChange={e => { setMotivo(e.target.value); setErro(""); }}
            rows={2}
            maxLength={MOTIVO_MAX}
            placeholder={tipo === "sangria" ? "Ex.: levado ao cofre" : "Ex.: reforço de troco"}
            aria-label="Motivo do movimento"
          />
        </div>

        {/* Quanto já saiu sem senha neste caixa (TD047), no lugar onde o
            quadro da senha aparece quando a soma passa do limite. */}
        {tipo === "sangria" && !precisaSenha && jaRetirado > 0 && (
          <div className="movimento-caixa__ja-retirado">
            {fraseDoJaRetirado({ jaRetirado, limite: limiteEfetivo })}
          </div>
        )}

        {/* Autorização acima do limite (CAIXA.md): só a senha, de qualquer
            gerente ou admin; o banco descobre de quem é. */}
        {precisaSenha && (
          <div className="movimento-caixa__autorizacao">
            <div className="movimento-caixa__aviso" role={pedidaPeloBanco ? "alert" : undefined}>
              {senhaNecessaria(limiteEfetivo, jaRetirado)}
            </div>
            <input
              ref={campoSenhaRef}
              className="movimento-caixa__senha"
              type="password"
              value={senha}
              onChange={e => { setSenha(e.target.value); setSenhaErro(""); }}
              placeholder="Senha do gerente ou admin"
              aria-label="Senha do gerente ou admin"
              // Autorização de gerente — nunca o login de quem está no
              // terminal. Sem isto o navegador autopreenchia a senha salva
              // do usuário logado e a sangria saía autorizada sozinha.
              name="autorizacao-gerente"
              autoComplete="new-password"
              data-1p-ignore
              data-lpignore="true"
              aria-invalid={senhaErro ? true : undefined}
            />
            {senhaErro && (
              <div role="alert" className="movimento-caixa__erro">
                {senhaErro}
              </div>
            )}
          </div>
        )}

        {erro && (
          <div role="alert" className="movimento-caixa__erro">
            {erro}
          </div>
        )}

        {/* Por que ainda não dá para confirmar — antes de deixar errar */}
        {pendencia && !salvando && (
          <div className="movimento-caixa__pendencia">
            {pendencia}
          </div>
        )}

        <div className="movimento-caixa__botoes">
          <button
            type="button"
            className="movimento-caixa__botao-cancelar"
            onClick={onClose}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="movimento-caixa__botao-confirmar"
            onClick={confirmar}
            disabled={!pode}
          >
            {salvando
              ? "Registrando..."
              : tipo === "sangria" ? "✓ Registrar retirada" : "✓ Registrar entrada"}
          </button>
        </div>
        </>
        )}
      </div>
    </div>
  );
}
