import { useEffect, useRef, useState } from "react";
import { lerMeusPedidos, mandarPedido } from "@/features/qrNaMesa/dados/mesaPublica";
import { guardarSacola, lerSacola } from "@/features/qrNaMesa/dados/sacolaGuardada";
import {
  avisoDoPreco, chaveAleatoria, comObservacao, comQuantidade, depoisDeConsultar, depoisDeMandar, naTela, paraMandar, podeMandar, quantosItens,
  textoDaFalhaDoEnvio, totalDaSacola, MAX_ITENS, VALE_POR_MS,
} from "@/features/qrNaMesa/regras/sacolaDaMesa";
import { useRepetirEnquantoVisivel } from "@/pages/delivery/useRepetirEnquantoVisivel";

const ESPERANDO_MS = 15_000;
const PARADO_MS = 60_000;
const SEM_PEDIDOS = [];

/**
 * O pedido do cliente na página da mesa (rodada 310): o que ele está escolhendo, guardado
 * no celular dele, e o que ele já mandou, consultado de tempos em tempos.
 *
 * O envio leva um número sorteado antes de sair. Sem resposta, ninguém sabe se ele chegou:
 * a sacola fica como está, repetir manda o mesmo número, e o banco não cria outro.
 *
 * @param {string} codigo o do QR Code
 * @param {{ pagina: object|null, pronta: boolean, recarregar: () => void, invalidar: () => void }} p da `useMesaPublica`
 */
export function useMeuPedido(codigo, { pagina, pronta, recarregar, invalidar }) {
  const [sacola, setSacola] = useState(() => lerSacola(codigo));
  const [pedidos, setPedidos] = useState(SEM_PEDIDOS);
  const [mandando, setMandando] = useState(false);
  const [aviso, setAviso] = useState("");
  // Só a resposta mais nova vale, como nos botões da mesa.
  const vez = useRef(0);
  const ocupado = useRef(false);
  const deAgora = useRef(sacola);

  const mudar = (nova) => {
    deAgora.current = nova;
    setSacola(nova);
    guardarSacola(codigo, nova);
  };
  const mexer = (linhas) => {
    if (ocupado.current) return;
    setAviso("");
    mudar({ ...deAgora.current, linhas, mexidaEm: Date.now() });
  };

  const ativo = pagina?.pede === true;
  const linhas = ativo ? naTela(sacola.linhas, pagina.itens) : [];

  const consultar = async () => {
    const { chave } = deAgora.current;
    if (ocupado.current || !chave) return;
    const minha = ++vez.current;
    const { data, error } = await lerMeusPedidos(codigo, chave);
    if (minha !== vez.current || error) return;
    if (!data) { invalidar(); return; }
    setPedidos(data);
    const acerto = depoisDeConsultar(deAgora.current, data);
    if (!acerto) return;
    mudar(acerto.sacola);
    setAviso(acerto.aviso);
  };
  const acompanhando = pronta && Boolean(sacola.chave) && Date.now() - sacola.mandouEm < VALE_POR_MS;
  const consultarAgora = useRef(consultar);
  useEffect(() => { consultarAgora.current = consultar; });
  useEffect(() => { if (acompanhando) consultarAgora.current(); }, [acompanhando]);
  const espera = sacola.envio !== null || pedidos.some((p) => p.estado === "enviado");
  useRepetirEnquantoVisivel(consultar, espera ? ESPERANDO_MS : PARADO_MS, acompanhando);

  const mandar = async () => {
    if (ocupado.current || !podeMandar(linhas)) return;
    ocupado.current = true;
    setMandando(true);
    setAviso("");
    const agora = Date.now();
    const antes = deAgora.current;
    const totalVisto = totalDaSacola(linhas);
    // Outra aba desta mesa pode já ter sorteado a chave do aparelho. Guardada antes de sair:
    // fechar a página no meio do envio não perde o número dele.
    const chave = antes.chave || lerSacola(codigo).chave || chaveAleatoria();
    const envio = antes.envio ?? chaveAleatoria();
    mudar({ ...antes, chave, envio, mexidaEm: agora, mandouEm: agora });
    vez.current += 1;
    const { data, error } = await mandarPedido(codigo, chave, envio, paraMandar(antes.linhas));
    vez.current += 1; // o que foi lido no meio do envio é de antes dele
    ocupado.current = false;
    setMandando(false);
    if (error) {
      setAviso(textoDaFalhaDoEnvio(error));
      consultar();
      return;
    }
    if (!data) { invalidar(); return; }
    const depois = depoisDeMandar(deAgora.current, data);
    const entrou = data.resultado === "enviado" ? data.pedidos.find((p) => p.envio === envio) : null;
    const preco = entrou ? avisoDoPreco(totalVisto, entrou) : "";
    mudar(depois.sacola);
    setAviso(depois.aviso || preco);
    setPedidos(data.pedidos);
    // O cardápio ou a situação desta página está velho: traz o de agora.
    if (preco || ["mudou", "desligado", "fechado"].includes(data.resultado)) recarregar();
  };

  return {
    ativo,
    linhas,
    quantos: quantosItens(linhas),
    total: totalDaSacola(linhas),
    podeMandar: podeMandar(linhas),
    cheio: linhas.length >= MAX_ITENS,
    pedidos,
    mandando,
    aviso,
    quantidadeDe: (ref) => linhas.find((l) => l.ref === ref)?.qtd ?? 0,
    porQuantidade: (item, qtd) => mexer(comQuantidade(deAgora.current.linhas, item, qtd)),
    anotar: (ref, obs) => mexer(comObservacao(deAgora.current.linhas, ref, obs)),
    mandar,
  };
}
