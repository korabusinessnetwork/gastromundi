import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useCatalogo } from "@/context/AppContext";
import { fraseDaRecusa, semRespostaNoProdutoDoGrupo } from "@/features/cardapio/regras/recusaDeAcesso";
import { conferirCadastrosSemResposta, idsDosProdutos } from "@/features/cardapio/regras/cadastroSemResposta";
import { useRelerProdutos } from "@/features/cardapio/hooks/useRelerProdutos";
import { isErroDeRede } from "@/lib/offline/rede";
import { LuPlus, LuX, LuCircleAlert } from "react-icons/lu";
import "@/styles/chave.css";
import "./NovosProdutosInline.css";

/**
 * Cadastro de produtos SEM SAIR da montagem do grupo de escolha.
 *
 * O atrito que isto remove: para montar "escolha a cerveja" era preciso
 * abandonar a tela, cadastrar as seis cervejas uma a uma em Produtos e
 * voltar para montar o grupo. Agora digita-se os seis nomes aqui, de uma
 * vez, e eles já entram no grupo.
 *
 * O que NÃO muda: cada opção continua sendo um produto de verdade. É a
 * ligação com o produto que faz o estoque baixar, a margem existir e o
 * PDV saber o preço — uma opção que fosse só um texto solto venderia
 * "uma cerveja qualquer" e não daria baixa em nada.
 *
 * "Vender também avulso" é a diferença entre a lata de Coca (produto de
 * cardápio: conta estoque, tem margem, vende sozinha) e um item que só
 * existe dentro do combo — este entra como Insumo, a categoria que o
 * sistema já usa para o que não é item de cardápio.
 */

// Categoria de sistema para o que não é item de cardápio (ver
// src/lib/categoriasProduto.js).
const CATEGORIA_INTERNA = "Insumo";

const linhaVazia = () => ({ nome: "", preco: "" });

const nomeComparavel = (texto) => String(texto ?? "").trim().toLocaleLowerCase("pt-BR");

/**
 * Relê a lista de produtos agora e, se não der, a cada volta da internet, até uma
 * leitura dar certo (ajuste 2 da integração). Não depende deste painel continuar
 * aberto: quem cancela o painel sem internet e volta depois tem de achar na busca
 * o produto de cardápio que foi gravado sem resposta. `aoLer` roda depois da
 * leitura que deu certo (ajuste 3: o painel aberto confere nela o que ficou sem
 * resposta).
 */
function relerAteDarCerto(recarregarProdutos, aoLer) {
  if (!recarregarProdutos) return;
  const ler = () => Promise.resolve(recarregarProdutos()).then((r) => !r?.error, () => false);
  ler().then((leu) => {
    if (leu) { aoLer?.(); return; }
    const aoVoltar = () => {
      ler().then((ok) => {
        if (!ok) return;
        window.removeEventListener("online", aoVoltar);
        aoLer?.();
      });
    };
    window.addEventListener("online", aoVoltar);
  });
}

/**
 * As linhas sem as dos produtos achados na lista relida: a mesma linha, se a
 * pessoa não a mexeu, ou a primeira com o mesmo nome.
 */
function tirarLinhas(linhas, achados) {
  const restantes = [...linhas];
  for (const { pendente } of achados) {
    let i = restantes.indexOf(pendente.linha);
    if (i < 0) i = restantes.findIndex((l) => nomeComparavel(l.nome) === nomeComparavel(pendente.nome));
    if (i >= 0) restantes.splice(i, 1);
  }
  return restantes;
}

export default function NovosProdutosInline({ nomeInicial = "", categorias = [], onCriados, onCancelar }) {
  const { products, addProduct, recarregarProdutos } = useCatalogo();
  const { reler, esperarDesenho } = useRelerProdutos(products, recarregarProdutos);

  const [linhas, setLinhas] = useState([{ nome: nomeInicial, preco: "" }]);
  const [vendeAvulso, setVendeAvulso] = useState(true);
  const [vaiParaCozinha, setVaiParaCozinha] = useState(true);
  const [categoria, setCategoria] = useState(categorias[0] ?? "");
  const [salvando, setSalvando] = useState(false);
  // A frase das linhas que o banco recusou (nada foi gravado nelas).
  const [falha, setFalha] = useState(null);
  // Quantos ficaram sem resposta do banco, e se nasceram como Insumo.
  const [aviso, setAviso] = useState(null);

  // Ajuste 3 da integração: os cadastros sem resposta, com os ids da lista de
  // antes da tentativa. O Cadastrar seguinte, ou a releitura que a internet de
  // volta dispara, procura na lista relida o produto que cada um pode ter gravado.
  const semResposta = useRef(null);
  // Um Cadastrar em curso: a conferência que vem da releitura espera por ele.
  const ocupado = useRef(false);
  const montado = useRef(true);
  useEffect(() => {
    montado.current = true;
    return () => { montado.current = false; };
  }, []);
  // A conferência que vem da releitura roda fora do desenho: usa o grupo e as
  // linhas de agora, e não os do Cadastrar que ficou sem resposta.
  const atuais = useRef({ linhas, onCriados, onCancelar });
  useLayoutEffect(() => {
    atuais.current = { linhas, onCriados, onCancelar };
  });

  const alterar = (i, patch) => setLinhas(linhas.map((l, n) => (n === i ? { ...l, ...patch } : l)));
  const remover = (i) => setLinhas(linhas.length === 1 ? [linhaVazia()] : linhas.filter((_, n) => n !== i));
  const acrescentar = () => setLinhas([...linhas, linhaVazia()]);

  // Enter na última linha acrescenta outra: quem está cadastrando seis
  // cervejas digita seis vezes, não clica seis vezes.
  const aoTeclar = (i) => (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (i === linhas.length - 1) acrescentar();
  };

  const preenchidas = linhas.filter((l) => l.nome.trim());
  // Produto de cardápio sem preço é produto que ninguém consegue vender —
  // e o cardápio público nem publica (migration 20261128). Melhor exigir
  // aqui do que deixar cadastrar e quebrar depois. Insumo não tem preço de
  // venda, então a exigência não vale para ele.
  const semPreco = vendeAvulso && preenchidas.some((l) => !(Number(l.preco) > 0));
  const semCategoria = vendeAvulso && !categoria.trim();
  const podeCriar = preenchidas.length > 0 && !semPreco && !semCategoria && !salvando;

  // Logo depois da releitura que deu certo, com o painel aberto e sem um
  // Cadastrar em curso: o produto achado entra no grupo e a linha dele sai. O que
  // não foi achado fica para o Cadastrar seguinte, que relê de novo antes (esta
  // releitura pode ter vindo antes de o banco terminar de gravar).
  const conferirDepoisDaReleitura = async () => {
    const alvo = semResposta.current;
    if (!montado.current || ocupado.current || !alvo) return;
    const produtos = await esperarDesenho();
    if (!montado.current || ocupado.current || semResposta.current !== alvo) return;
    const { achados, semProduto } = conferirCadastrosSemResposta({ ...alvo, produtos });
    if (achados.length === 0) return;
    const idsAntes = new Set(alvo.idsAntes);
    for (const { produto } of achados) idsAntes.add(String(produto.id));
    semResposta.current = semProduto.length > 0 ? { ...alvo, idsAntes, pendentes: semProduto } : null;
    setAviso(semProduto.length > 0 ? { quantos: semProduto.length, insumo: alvo.insumo } : null);
    const { linhas: linhasAgora, onCriados: entregar, onCancelar: fechar } = atuais.current;
    entregar(achados.map((a) => a.produto));
    const restantes = tirarLinhas(linhasAgora, achados);
    if (restantes.some((l) => l.nome.trim())) setLinhas(restantes);
    else fechar();
  };

  const criar = async () => {
    if (!podeCriar) return;
    ocupado.current = true;
    setSalvando(true);

    let aCadastrar = preenchidas;
    let lista = products;
    // O que a tentativa anterior gravou sem resposta entra no grupo sem um
    // segundo cadastro (ajuste 3 da integração).
    const jaGravados = [];
    const anterior = semResposta.current;
    if (anterior) {
      const { error: erroDaReleitura, produtos } = await reler();
      if (erroDaReleitura) {
        // Sem a lista relida não dá para saber se a tentativa anterior gravou:
        // nada é cadastrado, e a frase de sem resposta continua.
        ocupado.current = false;
        setSalvando(false);
        return;
      }
      lista = produtos;
      const { achados } = conferirCadastrosSemResposta({ ...anterior, produtos });
      semResposta.current = null;
      setAviso(null);
      jaGravados.push(...achados.map((a) => a.produto));
      aCadastrar = tirarLinhas(preenchidas, achados);
    }
    setFalha(null);

    const idsAntes = idsDosProdutos(lista);
    const criados = [];
    const falharam = [];
    // Sem resposta do banco (ajuste 2 da integração): o produto pode ter sido
    // gravado e só a resposta se perdeu.
    const semRespostaAgora = [];
    let recusa = null;
    for (const linha of aCadastrar) {
      const categoriaDoProduto = vendeAvulso ? categoria.trim() : CATEGORIA_INTERNA;
      const { data, error } = await addProduct({
        name: linha.nome.trim(),
        price: vendeAvulso ? Number(linha.preco) : 0,
        category: categoriaDoProduto,
        active: true,
        produzivel: vaiParaCozinha,
      });
      if (!error && data) {
        criados.push(data);
        continue;
      }
      const frase = fraseDaRecusa(error);
      if (!frase && isErroDeRede(error)) {
        semRespostaAgora.push({ nome: linha.nome.trim(), categoria: categoriaDoProduto, linha });
        continue;
      }
      falharam.push(linha);
      recusa = recusa ?? frase;
    }

    ocupado.current = false;
    setSalvando(false);
    // Os que deram certo entram no grupo mesmo se outro falhou — refazer o
    // que já funcionou seria criar produto repetido. Os achados na lista relida
    // entram junto, numa entrega só.
    const entram = [...jaGravados, ...criados];
    if (entram.length > 0) onCriados(entram);
    if (semRespostaAgora.length > 0) {
      // O que ficou sem resposta pode estar gravado: a lista é relida, e o
      // produto que não estava nela antes, com o mesmo nome e a mesma categoria,
      // é o gravado. Os cadastrados agora não contam.
      const ids = new Set(idsAntes);
      for (const p of criados) ids.add(String(p.id));
      semResposta.current = { idsAntes: ids, pendentes: semRespostaAgora, insumo: !vendeAvulso };
      setAviso({ quantos: semRespostaAgora.length, insumo: !vendeAvulso });
      relerAteDarCerto(recarregarProdutos, conferirDepoisDaReleitura);
    }
    if (falharam.length > 0 || semRespostaAgora.length > 0) {
      setLinhas(aCadastrar.filter((l) => falharam.includes(l) || semRespostaAgora.some((s) => s.linha === l)));
      if (falharam.length > 0) {
        // Rodada 300: a recusa a quem perdeu o cargo de gestão não se resolve
        // tentando de novo (o catálogo já pediu a releitura do cadastro). A da
        // mensalidade também não, e tem a frase dela (ajuste da revisão). O resto
        // é o banco que respondeu recusando: nada foi gravado.
        const oQueFazer = recusa ?? "Tente de novo.";
        setFalha(
          falharam.length === 1
            ? `Não deu para cadastrar este produto. ${oQueFazer}`
            : `Não deu para cadastrar ${falharam.length} produtos. ${oQueFazer}`,
        );
      }
      return;
    }
    onCancelar();
  };

  const erro = [falha, aviso ? semRespostaNoProdutoDoGrupo(aviso.quantos, { insumo: aviso.insumo }) : null]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="novos-produtos">
      <div className="novos-produtos__titulo">Cadastrar produto novo</div>
      <p className="novos-produtos__ajuda">
        Escreva um por linha, eles são criados de verdade e já entram neste grupo.
      </p>

      <div className="novos-produtos__linhas">
        {linhas.map((linha, i) => (
          <div key={i} className="novos-produtos__linha">
            <input
              value={linha.nome}
              onChange={(e) => alterar(i, { nome: e.target.value })}
              onKeyDown={aoTeclar(i)}
              placeholder="Nome do produto"
              maxLength={120}
              className="novos-produtos__nome"
            />
            {vendeAvulso && (
              <div className="novos-produtos__preco-campo">
                <span className="novos-produtos__cifrao">R$</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={linha.preco}
                  onChange={(e) => alterar(i, { preco: e.target.value })}
                  onKeyDown={aoTeclar(i)}
                  placeholder="0,00"
                  className="novos-produtos__preco"
                />
              </div>
            )}
            <button aria-label="Tirar esta linha"
              type="button"
              onClick={() => remover(i)}
              className="novos-produtos__remover"
              title="Tirar esta linha"
            >
              <LuX size={15} />
            </button>
          </div>
        ))}
      </div>

      <button type="button" onClick={acrescentar} className="novos-produtos__mais">
        <LuPlus size={14} /> Acrescentar linha
      </button>

      <label className="chave">
        <input
          type="checkbox"
          checked={vendeAvulso}
          onChange={(e) => setVendeAvulso(e.target.checked)}
          className="chave__campo"
        />
        <span className="chave__pino" />
        <span className="chave__texto">
          <span className="chave__titulo">Vender também avulso, no cardápio</span>
          <span className="chave__ajuda">
            Ligado: é produto de cardápio: conta estoque, tem margem e pode ser vendido sozinho
            (uma lata de refrigerante). Desligado: entra como Insumo e só existe dentro do combo.
          </span>
        </span>
      </label>

      <label className="chave">
        <input
          type="checkbox"
          checked={vaiParaCozinha}
          onChange={(e) => setVaiParaCozinha(e.target.checked)}
          className="chave__campo"
        />
        <span className="chave__pino" />
        <span className="chave__texto">
          <span className="chave__titulo">Vai para a cozinha preparar</span>
          <span className="chave__ajuda">
            Desligue para bebida de geladeira e afins, que saem sem passar pela produção.
          </span>
        </span>
      </label>

      {vendeAvulso && (
        <div className="novos-produtos__campo">
          <label className="novos-produtos__rotulo" htmlFor="novos-produtos-categoria">Categoria</label>
          <input
            id="novos-produtos-categoria"
            list="novos-produtos-categorias"
            value={categoria}
            onChange={(e) => setCategoria(e.target.value)}
            placeholder="Ex.: Bebidas"
            maxLength={60}
            className="novos-produtos__categoria"
          />
          <datalist id="novos-produtos-categorias">
            {categorias.map((c) => <option key={c} value={c} />)}
          </datalist>
        </div>
      )}

      {erro && (
        <div className="novos-produtos__erro">
          <LuCircleAlert size={14} /> {erro}
        </div>
      )}

      <div className="novos-produtos__acoes">
        <button
          type="button"
          onClick={criar}
          disabled={!podeCriar}
          title={
            semPreco ? "Falta o preço de algum produto"
              : semCategoria ? "Escolha a categoria"
                : preenchidas.length === 0 ? "Escreva ao menos um nome"
                  : undefined
          }
          className="novos-produtos__criar"
        >
          {salvando
            ? "Cadastrando…"
            : `Cadastrar ${preenchidas.length || ""} ${preenchidas.length === 1 ? "produto" : "produtos"}`.replace("  ", " ")}
        </button>
        <button type="button" onClick={onCancelar} className="novos-produtos__cancelar">
          Cancelar
        </button>
      </div>
    </div>
  );
}
