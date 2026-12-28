import "./ConferindoAcesso.css";

/**
 * A espera da rota protegida enquanto a carga do estabelecimento não termina e
 * a permissão da tela ainda pode chegar com ela (rodada 297). Não mostra a tela,
 * que a pessoa talvez não possa abrir, e não manda para outra, que tiraria
 * quem pode. Some sozinha quando a carga termina: a tela abre ou a rota manda
 * para a primeira tela que a pessoa abre.
 */
export default function ConferindoAcesso() {
  return (
    <div className="conferindo-acesso" role="status" aria-live="polite">
      Conferindo o seu acesso…
    </div>
  );
}
