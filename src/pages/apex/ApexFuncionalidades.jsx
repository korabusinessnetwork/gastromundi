import "./ApexFuncionalidades.css";

/**
 * Seção "#funcionalidades", grid de 8 cards com o que vem no pacote
 * único (o sistema web inteiro: PDV, comandas e a retaguarda), mais o
 * banner "com a sua marca", que leva ao cadastro. Números grandes e cor alternando por card ajudam
 * o olho a escanear os 8 itens sem esforço (intuitivo por repetição
 * de padrão visual, sem precisar ler número por número).
 */
const FUNCIONALIDADES = [
  {
    numero: "01",
    titulo: "PDV de balcão e caixa",
    descricao:
      "Venda rápida com busca e atalhos, abertura e fechamento de caixa com conferência.",
    cor: "roxo",
  },
  {
    numero: "02",
    titulo: "Mesas e comandas",
    descricao:
      "Mapa do salão em tempo real: abra, transfira e divida comandas sem papel nem confusão.",
    cor: "azul",
  },
  {
    numero: "03",
    titulo: "Cadastro de produtos",
    descricao:
      "Produtos, categorias, adicionais e opções de escolha, com o cardápio sempre igual em todo lugar.",
    cor: "verde",
  },
  {
    numero: "04",
    titulo: "Estoque e insumos",
    descricao:
      "Baixa automática por ficha técnica e alerta antes de acabar o que mais vende.",
    cor: "roxo",
  },
  {
    numero: "05",
    titulo: "Delivery",
    descricao:
      "Cardápio online com o seu endereço, pedidos entrando direto no sistema e taxa por bairro ou distância.",
    cor: "azul",
  },
  {
    numero: "06",
    titulo: "Nota fiscal",
    descricao:
      "NFC-e emitida em um toque na hora de receber, com o certificado do seu estabelecimento.",
    cor: "verde",
  },
  {
    numero: "07",
    titulo: "Relatórios",
    descricao:
      "Vendas por hora, por produto e por funcionário, para decidir com número e não com palpite.",
    cor: "roxo",
  },
  {
    numero: "08",
    titulo: "Painel do dono",
    descricao:
      "O dia do negócio numa tela só: faturamento, ticket médio e alerta de custo da mercadoria.",
    cor: "azul",
  },
];

export default function ApexFuncionalidades() {
  return (
    <section id="funcionalidades" className="apex-func">
      <div className="apex-container apex-func__container">
        <div className="apex-func__intro">
          <span className="apex-kicker">Funcionalidades</span>
          <h2 className="apex-func__titulo">
            Do caixa à retaguarda, tudo no mesmo sistema
          </h2>
        </div>

        <div className="apex-func__grid">
          {FUNCIONALIDADES.map((item) => (
            <div className="apex-func__card" key={item.numero}>
              <span
                className={`apex-func__numero apex-func__numero--${item.cor}`}
              >
                {item.numero}
              </span>
              {/* Wrapper agrupando título+descrição: no desktop o card
                  continua empilhado (número em cima), mas em tablet/mobile
                  ele vira layout horizontal (número à esquerda, texto à
                  direita) — o wrapper é o que permite girar só o texto
                  junto, sem separar número de título/descrição. */}
              <div className="apex-func__cardTexto">
                <h3 className="apex-func__cardTitulo">{item.titulo}</h3>
                <span className="apex-func__cardDescricao">
                  {item.descricao}
                </span>
              </div>
            </div>
          ))}
        </div>

        <div className="apex-func__banner">
          <div className="apex-func__bannerTexto">
            <span className="apex-kicker apex-kicker--verde">
              Com a sua marca
            </span>
            <span className="apex-func__bannerTitulo">
              O sistema fica com a cara do seu negócio
            </span>
            <span className="apex-func__bannerParagrafo">
              Seu nome, seu logo e suas cores na tela da equipe e no cardápio
              online. Tudo isso já vem no pacote, sem módulo extra.
            </span>
          </div>
          <a
            href="/comecar"
            className="apex-botao apex-botao--branco apex-func__bannerCta"
          >
            Começar agora
          </a>
        </div>
      </div>
    </section>
  );
}
