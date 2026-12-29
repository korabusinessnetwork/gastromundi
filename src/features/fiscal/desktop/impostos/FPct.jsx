import CampoDinheiro from "@/components/shared/CampoDinheiro";

// A alíquota em %, com a leitura do campo de dinheiro (rodada 330): "18,5" é
// 18,5%, também com o navegador em inglês, que no campo de número perdia a
// vírgula. Quatro casas, como a coluna guarda (numeric(7,4)). Entrega à tela o
// número, `null` no vazio e NaN no que não dá para entender, com a frase do
// porquê debaixo do campo.
export default function FPct({ id, value, onChange, placeholder = "0,00" }) {
  return (
    <CampoDinheiro
      id={id}
      percentual
      casas={4}
      valor={value ?? ""}
      onValor={onChange}
      placeholder={placeholder}
      className="impostos-admin__pct-input"
    >
      {(campo, aviso) => (
        <>
          <div className="impostos-admin__pct-wrap">
            {campo}
            <span className="impostos-admin__pct-simbolo">%</span>
          </div>
          {aviso}
        </>
      )}
    </CampoDinheiro>
  );
}
