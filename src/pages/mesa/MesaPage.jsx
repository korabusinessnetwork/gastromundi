import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { LuCloudOff, LuQrCode, LuWifiOff } from "react-icons/lu";
import {
  aplicarTituloDocumento, aplicarVariaveisTema, gerarVariaveisTema, limparVariaveisTema, logoUrlTenant, nomeExibicaoTenant,
} from "@/lib/tema";
import { layoutDoTema, varianteDoHorario, variaveisDoLayout } from "@/layouts";
import CardapioDaMesa from "@/features/qrNaMesa/componentes/CardapioDaMesa";
import { rotuloDaMesa } from "@/features/qrNaMesa/regras/enderecoDaMesa";
import BarraDoPedido from "./BarraDoPedido";
import BotoesDaMesa from "./BotoesDaMesa";
import FolhaDoPedido from "./FolhaDoPedido";
import { useBuscaEmFoco } from "./useBuscaEmFoco";
import { useMesaPublica } from "./useMesaPublica";
import { useMeuPedido } from "./useMeuPedido";
import "./MesaPage.css";

function Recado({ Icone, titulo, children, acao }) {
  return (
    <main className="mesa-publica mesa-publica--recado">
      <Icone aria-hidden="true" />
      <h1>{titulo}</h1>
      <p>{children}</p>
      {acao}
    </main>
  );
}

/**
 * A página que o cliente abre apontando a câmera para o QR Code da mesa (rodada 301):
 * o cardápio do salão, chamar o garçom e pedir a conta. Sem login e sem cadastro.
 *
 * Intuitivo porque a pessoa chega vendo o que foi buscar (o cardápio) e, sempre embaixo
 * do polegar, os dois únicos botões, com o nome do que ela diria em voz alta. Não há
 * menu, nem passo, nem palavra do sistema. Quando o dono deixa pedir pelo celular (rodada
 * 310), cada item ganha o Adicionar, e uma barra em cima dos botões leva ao pedido.
 *
 * Quem diz de que estabelecimento é a página é o código, e não o endereço. Por isso a
 * marca não é lida nem gravada no aparelho: num endereço dividido, ela vestiria o login
 * de outra loja.
 */
export default function MesaPage() {
  const { codigo } = useParams();
  const { fase, pagina, situacao, libera, chamando, aviso, chamar, tentarDeNovo, recarregar, invalidar } = useMesaPublica(codigo);
  const [buscando, avisarFoco] = useBuscaEmFoco();
  const pedido = useMeuPedido(codigo, { pagina, pronta: fase === "pronta", recarregar, invalidar });
  const [vendoPedido, setVendoPedido] = useState(false);

  const nome = pagina ? nomeExibicaoTenant(pagina.tema, pagina.nome) : "";
  useEffect(() => {
    if (!pagina) return;
    limparVariaveisTema();
    aplicarVariaveisTema({
      ...variaveisDoLayout(layoutDoTema(pagina.tema), varianteDoHorario(new Date().getHours())),
      ...gerarVariaveisTema(pagina.tema),
    });
    aplicarTituloDocumento(`${nome}, ${rotuloDaMesa(pagina.mesa)}`);
  }, [pagina, nome]);

  if (fase === "carregando") return <main className="mesa-publica mesa-publica--recado"><p role="status">Abrindo o cardápio…</p></main>;
  if (fase === "invalido") {
    return (
      <Recado Icone={LuQrCode} titulo="Este QR Code não vale mais">
        Ele pode ter sido trocado. Peça ao garçom o cardápio ou o QR Code novo da mesa.
      </Recado>
    );
  }
  const deNovo = <button type="button" className="mesa-publica__de-novo" onClick={tentarDeNovo}>Tentar de novo</button>;
  if (fase === "sem-internet") {
    return <Recado Icone={LuWifiOff} titulo="Sem internet" acao={deNovo}>Confira o Wi-Fi ou os dados do celular. O cardápio abre assim que ela voltar.</Recado>;
  }
  if (fase === "falhou") {
    return <Recado Icone={LuCloudOff} titulo="Não conseguimos abrir o cardápio" acao={deNovo}>Espere um instante e tente de novo, ou peça o cardápio ao garçom.</Recado>;
  }

  const logo = logoUrlTenant(pagina.tema);
  return (
    <div className={`mesa-publica${buscando ? " mesa-publica--buscando" : ""}`}>
      <header className="mesa-publica__topo">
        <div className="mesa-publica__marca">
          {logo && <img src={logo} alt="" className="mesa-publica__logo" />}
          <h1 className="mesa-publica__nome">{nome}</h1>
          <span className="mesa-publica__mesa">{rotuloDaMesa(pagina.mesa)}</span>
        </div>
      </header>
      <main className="mesa-publica__rolagem">
        <div className="mesa-publica__conteudo"><CardapioDaMesa itens={pagina.itens} onFocoNaBusca={avisarFoco} pedido={pedido.ativo ? pedido : null} /></div>
      </main>
      <BotoesDaMesa mesa={pagina.mesa} situacao={situacao} libera={libera} chamando={chamando} aviso={aviso} onChamar={chamar}>
        <BarraDoPedido pedido={pedido} onVer={() => setVendoPedido(true)} />
      </BotoesDaMesa>
      {vendoPedido && <FolhaDoPedido pedido={pedido} mesa={pagina.mesa} atendendo={situacao.atendendo} onFechar={() => setVendoPedido(false)} />}
    </div>
  );
}
