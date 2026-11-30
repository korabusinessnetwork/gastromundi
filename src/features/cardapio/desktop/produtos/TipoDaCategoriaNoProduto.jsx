import { useState } from "react";
import { precisaTipoRadar } from "@/features/cardapio/regras/tipoRadar";
import EscolhaTipoRadar from "./EscolhaTipoRadar";

// No cadastro do produto: se a categoria escolhida ainda não tem tipo (comida,
// bebida...), a pergunta aparece logo abaixo dela. Assim quem cria a categoria
// pelo próprio produto também já a deixa pronta para o Radar de oportunidades.
// A escolha feita aqui fica guardada na janela: "Outro" não grava ligação no
// banco, e sem isso a pergunta continuaria aparecendo sem nada marcado.
export default function TipoDaCategoriaNoProduto({ categoria, opcoesTipo, tipoDaCategoria, definirTipoCategoria }) {
  const [escolhidos, setEscolhidos] = useState({});
  const cat = String(categoria ?? "").trim();
  if (!precisaTipoRadar(cat)) return null;
  const atual = tipoDaCategoria(cat);
  const escolhidoAqui = escolhidos[cat];
  if (atual == null && escolhidoAqui === undefined) {
    // ainda sem tipo: pergunta
  } else if (escolhidoAqui === undefined) {
    return null; // já tinha tipo antes de abrir a janela: não pergunta de novo
  }
  const escolher = async (valor) => {
    setEscolhidos((e) => ({ ...e, [cat]: valor }));
    await definirTipoCategoria(cat, valor);
  };
  return (
    <div className="produtos-view__cat-nova-tipo">
      <EscolhaTipoRadar opcoes={opcoesTipo} valor={atual ?? escolhidoAqui ?? null} onEscolher={escolher} titulo={`"${cat}" é de que tipo?`} />
    </div>
  );
}
