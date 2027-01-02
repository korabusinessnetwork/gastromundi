import { useState } from "react";
import { lerValor } from "@/features/caixa/regras/caixaMovimentos";
import { montarCodigoPix } from "@/features/caixa/regras/codigoPix";
import QrPix from "./QrPix";

/**
 * O QR Code de teste do cadastro: o dono lê com o próprio banco, ou cola o
 * código nele (no celular o banco está no mesmo aparelho), e confere o nome
 * antes de confiar. Começa em R$ 0,01, e o valor é à escolha.
 */
export default function TesteQrPix({ dados, antesDeSalvar = false }) {
  const [texto, setTexto] = useState("0,01");
  const valor = lerValor(texto) ?? 0;
  const codigo = montarCodigoPix({ ...dados, valor });
  return (
    <div className="chave-pix__teste">
      <div className="chave-pix__campo chave-pix__campo--valor">
        <label className="chave-pix__rotulo" htmlFor="chave-pix-valor-teste">Valor do teste, em reais</label>
        <input
          id="chave-pix-valor-teste"
          type="text"
          inputMode="decimal"
          className="chave-pix__input"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
      </div>
      {codigo ? (
        <QrPix codigo={codigo} valor={valor} nome={dados.nome} titulo="QR Code de teste" rolar={!antesDeSalvar}>
          <p className="chave-pix__dica chave-pix__dica--teste">
            Leia com o aplicativo do seu banco, ou toque em Copiar código e cole no Pix copia e cola dele. O nome que
            aparecer lá é o do dono da conta desta chave, e é o que o cliente vê. Se não for o do estabelecimento,
            confira a chave{antesDeSalvar ? " antes de salvar" : ""}.
          </p>
        </QrPix>
      ) : (
        <p className="chave-pix__dica">Digite um valor maior que zero para ver o QR Code de teste.</p>
      )}
    </div>
  );
}
