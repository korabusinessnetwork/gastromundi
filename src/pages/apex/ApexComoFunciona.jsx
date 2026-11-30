import "./ApexComoFunciona.css";

/**
 * "Como começar", os 3 passos do cadastro sozinho (/comecar), antes
 * da oferta do pacote. Numeração grande e cor progressiva (roxo → azul → verde)
 * reforça a ideia de caminho/sequência sem precisar de setas ou texto
 * extra explicando a ordem.
 */
const PASSOS = [
  {
    numero: "1",
    cor: "roxo",
    titulo: "Crie sua conta",
    texto:
      "Nome, e-mail e uma senha. É com essa senha que você vai entrar no seu sistema.",
  },
  {
    numero: "2",
    cor: "azul",
    titulo: "Escolha o endereço do seu sistema",
    texto:
      "O nome do seu negócio vira o endereço por onde você e sua equipe entram, e a gente confere na hora se está livre.",
  },
  {
    numero: "3",
    cor: "verde",
    titulo: "Pague e comece a vender",
    texto:
      "Com o pagamento aprovado, o sistema é criado na hora e você já entra como dono, pronto para cadastrar o cardápio.",
  },
];

export default function ApexComoFunciona() {
  return (
    <section id="como-funciona" className="apex-passos">
      <div className="apex-container apex-passos__container">
        <div className="apex-passos__intro">
          <span className="apex-kicker">Como começar</span>
          <h2 className="apex-passos__titulo">
            Do cadastro à primeira venda em 3 passos
          </h2>
        </div>

        <div className="apex-passos__grid">
          {PASSOS.map((passo) => (
            <div className="apex-passos__card" key={passo.numero}>
              <span
                className={`apex-passos__numero apex-passos__numero--${passo.cor}`}
              >
                {passo.numero}
              </span>
              <h3 className="apex-passos__cardTitulo">{passo.titulo}</h3>
              <span className="apex-passos__cardTexto">{passo.texto}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
