import { useEffect, useState } from "react";
import { LuCircleCheck, LuEye, LuQrCode } from "react-icons/lu";
import { useSessao, useConfig } from "@/context/AppContext";
import { useCadastroChavePix } from "@/features/caixa/hooks/useCadastroChavePix";
import { formatarChavePix, rotuloTipoChavePix, TIPOS_CHAVE_PIX } from "@/features/caixa/regras/chavePix";
import { LIMITE_CIDADE_PIX, LIMITE_NOME_PIX } from "@/features/caixa/regras/codigoPix";
import { pixNaMaquininha } from "@/features/pdv/regras/pixNaMaquininha";
import QrNaConta from "./QrNaConta";
import TesteQrPix from "./TesteQrPix";
import TrocasDaChavePix from "./TrocasDaChavePix";
import "./CadastroChavePix.css";

/**
 * Cadastro da chave Pix do estabelecimento, em Configurações, Meios de
 * pagamento (computador e celular). Rodada 230.
 *
 * Por que é intuitivo: uma pergunta por vez (qual tipo, qual chave, quem
 * recebe), o motivo do erro no próprio campo, e o QR Code de teste aparece
 * sozinho quando está tudo certo, antes do botão de salvar. Depois de salvo, o
 * cartão vira um resumo com três ações: testar, trocar e remover. Embaixo dele,
 * a chave do QR Code na conta impressa (rodada 323).
 *
 * Salvar é só pelo toque no botão, nunca pelo Enter: a chave nova passa a valer
 * na próxima cobrança de todos os aparelhos, e o dono confere o QR Code antes.
 *
 * @param {{ onEditando?: (editando: boolean) => void }} p a tela em volta
 *   esconde o próprio "Salvar" enquanto a chave é editada: um botão de salvar só
 */
export default function CadastroChavePix({ onEditando }) {
  const { addonHabilitado } = useSessao();
  const { metodosTef } = useConfig();
  const {
    estado, chave, trocas, lendoTrocas, podeMudar, form, dados, erros, salvando, erro, aviso,
    editar, cancelar, mudar, salvar, remover, tentarDeNovo, verMaisTrocas,
  } = useCadastroChavePix();
  const [saiuDe, setSaiuDe] = useState({}); // campos já visitados: só neles o erro aparece
  const [testando, setTestando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const naMaquininha = pixNaMaquininha({ tefLigado: addonHabilitado?.("tef"), metodosTef });

  const editando = form !== null;
  useEffect(() => {
    onEditando?.(editando);
    return () => onEditando?.(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- avisa só quando a edição abre ou fecha
  }, [editando]);

  const abrir = () => {
    setSaiuDe({});
    setTestando(false);
    editar();
  };
  const campo = (nome) => ({
    value: form[nome],
    onChange: (e) => mudar({ [nome]: e.target.value }),
    onBlur: () => setSaiuDe((v) => ({ ...v, [nome]: true })),
    "aria-invalid": Boolean(saiuDe[nome] && erros[nome]),
    className: "chave-pix__input",
  });
  const motivo = (nome) => (saiuDe[nome] && erros[nome] ? <span className="chave-pix__erro-campo">{erros[nome]}</span> : null);
  const tipo = TIPOS_CHAVE_PIX.find((t) => t.id === form?.tipo);

  return (
    <section className="chave-pix" aria-label="Pix com QR Code">
      <h3 className="chave-pix__titulo"><LuQrCode aria-hidden="true" /> Pix com QR Code</h3>
      <p className="chave-pix__ajuda">
        Com a chave Pix do estabelecimento cadastrada, o caixa e o celular mostram um QR Code com o valor exato da
        conta. O dinheiro cai direto na sua conta. Se você quiser, a conta impressa também sai com ele, para o cliente
        pagar da mesa.
      </p>
      {naMaquininha && (
        <p className="chave-pix__nota">
          O Pix está marcado para passar na maquininha, então o caixa não mostra nem imprime este QR Code. Para usar o QR Code,
          desmarque o Pix em Maquininha (TEF), logo abaixo.
        </p>
      )}

      {estado === "carregando" && <p className="chave-pix__ajuda" role="status">Carregando a chave Pix...</p>}

      {estado === "erro" && !editando && (
        <div className="chave-pix__linha">
          <p className="chave-pix__erro" role="alert">Não deu para ler a chave Pix. Confira a internet e tente de novo.</p>
          <button type="button" className="chave-pix__btn" onClick={tentarDeNovo}>Tentar de novo</button>
        </div>
      )}

      {estado === "acesso_mudou" && !editando && (
        <p className="chave-pix__erro" role="alert">Seu acesso mudou. Saia e entre de novo para ver a chave Pix.</p>
      )}

      {estado === "sem_chave" && !editando && podeMudar && (
        <button type="button" className="chave-pix__btn chave-pix__btn--principal" onClick={abrir}>Cadastrar chave Pix</button>
      )}

      {estado === "cadastrada" && !editando && (
        <>
          <dl className="chave-pix__resumo">
            <div><dt>{rotuloTipoChavePix(chave.tipo)}</dt><dd>{formatarChavePix(chave.tipo, chave.chave)}</dd></div>
            <div><dt>Quem recebe</dt><dd>{chave.nome}</dd></div>
            <div><dt>Cidade</dt><dd>{chave.cidade}</dd></div>
          </dl>
          {confirmando ? (
            <div className="chave-pix__confirmar">
              <p>Remover a chave? O caixa volta a cobrar em Pix sem o QR Code, na tela e na conta impressa.</p>
              <div className="chave-pix__acoes">
                <button type="button" className="chave-pix__btn" onClick={() => setConfirmando(false)}>Cancelar</button>
                <button
                  type="button"
                  className="chave-pix__btn chave-pix__btn--perigo"
                  disabled={salvando}
                  onClick={async () => { await remover(); setConfirmando(false); }}
                >
                  {salvando ? "Removendo..." : "Sim, remover"}
                </button>
              </div>
            </div>
          ) : (
            <div className="chave-pix__acoes">
              <button type="button" className="chave-pix__btn" aria-expanded={testando} onClick={() => setTestando((v) => !v)}>
                {testando ? "Fechar o teste" : "Testar QR Code"}
              </button>
              {podeMudar && (
                <>
                  <button type="button" className="chave-pix__btn" onClick={abrir}>Trocar chave</button>
                  <button type="button" className="chave-pix__btn chave-pix__btn--perigo" onClick={() => { setTestando(false); setConfirmando(true); }}>Remover</button>
                </>
              )}
            </div>
          )}
          {testando && !confirmando && <TesteQrPix dados={chave} />}
          {!confirmando && <QrNaConta nome={chave.nome} />}
        </>
      )}

      {editando && (
        <form className="chave-pix__form" onSubmit={(e) => e.preventDefault()}>
          <div className="chave-pix__campo">
            <span className="chave-pix__rotulo" id="chave-pix-tipo">Que tipo de chave é?</span>
            <div className="chave-pix__tipos" role="group" aria-labelledby="chave-pix-tipo">
              {TIPOS_CHAVE_PIX.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={form.tipo === t.id}
                  className={`chave-pix__tipo${form.tipo === t.id ? " chave-pix__tipo--ativo" : ""}`}
                  onClick={() => { mudar({ tipo: t.id }); setSaiuDe((v) => ({ ...v, chave: false })); }}
                >
                  {t.rotulo}
                </button>
              ))}
            </div>
            <p className={`chave-pix__visivel${tipo?.recomendada ? "" : " chave-pix__visivel--atencao"}`}>
              <LuEye aria-hidden="true" />
              <span>
                A chave fica visível para quem paga. Prefira a chave aleatória ou o CNPJ da empresa, em vez do seu CPF
                ou celular.
              </span>
            </p>
          </div>

          <div className="chave-pix__campo">
            <label className="chave-pix__rotulo" htmlFor="chave-pix-chave">Chave Pix, {tipo?.rotulo}</label>
            <input id="chave-pix-chave" type="text" inputMode={tipo?.teclado ?? "text"} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder={tipo?.exemplo} maxLength={100} {...campo("chave")} />
            {motivo("chave") ?? <span className="chave-pix__dica">Copie do aplicativo do seu banco, na área Pix, em Minhas chaves.</span>}
          </div>

          <div className="chave-pix__dupla">
            <div className="chave-pix__campo">
              <label className="chave-pix__rotulo" htmlFor="chave-pix-nome">Nome de quem recebe</label>
              <input id="chave-pix-nome" type="text" maxLength={LIMITE_NOME_PIX} {...campo("nome")} />
              {motivo("nome") ?? <span className="chave-pix__dica">Até {LIMITE_NOME_PIX} letras, o Pix não usa acento.</span>}
            </div>
            <div className="chave-pix__campo">
              <label className="chave-pix__rotulo" htmlFor="chave-pix-cidade">Cidade</label>
              <input id="chave-pix-cidade" type="text" maxLength={LIMITE_CIDADE_PIX} {...campo("cidade")} />
              {motivo("cidade") ?? <span className="chave-pix__dica">Até {LIMITE_CIDADE_PIX} letras, pode abreviar.</span>}
            </div>
          </div>

          {dados
            ? <TesteQrPix dados={dados} antesDeSalvar />
            : <p className="chave-pix__dica">Com tudo preenchido, aparece aqui um QR Code de teste para você conferir antes de salvar.</p>}

          {erro && <p className="chave-pix__erro" role="alert">{erro}</p>}
          <div className="chave-pix__acoes">
            <button type="button" className="chave-pix__btn" onClick={cancelar} disabled={salvando}>Cancelar</button>
            <button type="button" className="chave-pix__btn chave-pix__btn--principal" disabled={!dados || salvando} onClick={salvar}>
              {salvando ? "Salvando..." : "Salvar chave Pix"}
            </button>
          </div>
        </form>
      )}

      {!editando && erro && <p className="chave-pix__erro" role="alert">{erro}</p>}
      {aviso && <p className="chave-pix__ok" role="status"><LuCircleCheck aria-hidden="true" /> <span>{aviso}</span></p>}

      {!podeMudar && estado !== "carregando" && (
        <p className="chave-pix__nota">
          {estado === "sem_permissao"
            ? "Só o caixa, o gerente e o administrador veem a chave Pix, e só o administrador cadastra ou troca."
            : "Só o administrador cadastra ou troca a chave Pix."}
        </p>
      )}

      {!editando && <TrocasDaChavePix {...trocas} lendo={lendoTrocas} onVerMais={verMaisTrocas} />}
    </section>
  );
}
