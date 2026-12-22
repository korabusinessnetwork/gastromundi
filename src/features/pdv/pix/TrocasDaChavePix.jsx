import { avisoDeQuemTrocou, fraseDaTrocaDaChave } from "@/features/caixa/regras/chavePix";

const dataEHora = (iso) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

/**
 * Quem mexeu na chave Pix, da mudança mais nova para a mais antiga, dentro do
 * cadastro (o estilo é o de CadastroChavePix.css).
 *
 * Quem troca a chave desvia o dinheiro, então a lista nunca esconde nada
 * calada: diz quando há mais do que está na tela, e quando não deu para ler.
 * Quando o que falta é acesso (`falha` "acesso"), não oferece tentar de novo.
 */
export default function TrocasDaChavePix({ linhas, temMais, falha, lendo, onVerMais }) {
  if (linhas.length === 0 && !falha) return null;
  const semAcesso = falha === "acesso";
  return (
    <div className="chave-pix__trocas">
      <span className="chave-pix__rotulo" id="chave-pix-trocas">Quem mexeu na chave</span>
      {linhas.length > 0 && (
        <ul aria-labelledby="chave-pix-trocas">
          {linhas.map((t) => {
            const aviso = avisoDeQuemTrocou(t);
            return (
              <li key={t.id}>
                <time dateTime={t.quando}>{dataEHora(t.quando)}</time> {fraseDaTrocaDaChave(t)}
                {aviso ? <span className="chave-pix__troca-aviso">{aviso}</span> : null}
              </li>
            );
          })}
        </ul>
      )}
      {falha ? (
        <p className="chave-pix__erro" role="alert">
          {semAcesso
            ? "Seu acesso mudou. Saia e entre de novo para ver quem mexeu na chave."
            : "Não deu para ler quem mexeu na chave. Confira a internet e tente de novo."}
        </p>
      ) : temMais ? (
        <p className="chave-pix__dica">Estas são as últimas {linhas.length} mudanças, há outras mais antigas.</p>
      ) : null}
      {!semAcesso && (falha || temMais) && (
        <button type="button" className="chave-pix__btn" onClick={onVerMais} disabled={lendo}>
          {lendo ? "Carregando..." : falha ? "Tentar de novo" : "Ver mudanças mais antigas"}
        </button>
      )}
    </div>
  );
}
