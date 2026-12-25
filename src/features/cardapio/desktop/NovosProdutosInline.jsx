import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useCatalogo } from "@/context/AppContext";
import {
  conferenciaQueFalhouNoGrupo, fraseDaRecusa, gravadosForaDoGrupo, jaCadastradosSemAjuste, semRespostaNoProdutoDoGrupo,
} from "@/features/cardapio/regras/recusaDeAcesso";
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

// Cada linha tem uma chave que não muda quando a pessoa a edita: é por ela que o
// cadastro sem resposta reconhece a linha depois, mesmo com o nome corrigido
// (segundo ajuste da revisão da rodada 300).
let ultimaChave = 0;
const novaLinha = (nome = "") => ({ chave: ++ultimaChave, nome, preco: "" });

const nomeComparavel = (texto) => String(texto ?? "").trim().toLocaleLowerCase("pt-BR");
const centavos = (valor) => Math.round(Number(valor) * 100);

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
 * A linha de cada cadastro sem resposta: a mesma linha (pela chave), mesmo que a
 * pessoa tenha mudado o nome ou o preço; se ela foi tirada, uma linha com o mesmo
 * nome (a pessoa tirou e escreveu de novo); senão, nenhuma (a linha foi tirada).
 * Cada linha serve a um cadastro só.
 *
 * @returns {Map<object, object|null>}
 */
function casarComAsLinhas(pendentes, linhas) {
  const livres = new Set(linhas);
  const linhaDe = new Map();
  for (const pendente of pendentes) {
    const linha = linhas.find((l) => livres.has(l) && l.chave === pendente.chave);
    if (linha) { linhaDe.set(pendente, linha); livres.delete(linha); }
  }
  for (const pendente of pendentes) {
    if (linhaDe.has(pendente)) continue;
    const linha = linhas.find((l) => livres.has(l) && nomeComparavel(l.nome) === nomeComparavel(pendente.nome));
    linhaDe.set(pendente, linha ?? null);
    if (linha) livres.delete(linha);
  }
  return linhaDe;
}

/** O produto como a linha manda cadastrar, com as chaves do painel de agora. */
function produtoDaLinha(linha, { vendeAvulso, categoria, vaiParaCozinha }) {
  return {
    name: linha.nome.trim(),
    price: vendeAvulso ? Number(linha.preco) : 0,
    category: vendeAvulso ? categoria.trim() : CATEGORIA_INTERNA,
    produzivel: vaiParaCozinha,
  };
}

/**
 * O que mudou entre o produto gravado e a linha como está agora (o nome corrigido,
 * o preço, a categoria, a cozinha), ou null se nada mudou.
 */
function mudancasNoProduto(produto, alvo) {
  const mudancas = {};
  if (String(produto.name ?? "") !== alvo.name) mudancas.name = alvo.name;
  if (centavos(produto.price) !== centavos(alvo.price)) mudancas.price = alvo.price;
  if (String(produto.category ?? "") !== alvo.category) mudancas.category = alvo.category;
  if (produto.produzivel !== undefined && Boolean(produto.produzivel) !== alvo.produzivel) mudancas.produzivel = alvo.produzivel;
  return Object.keys(mudancas).length > 0 ? mudancas : null;
}

export default function NovosProdutosInline({ nomeInicial = "", categorias = [], onCriados, onCancelar }) {
  const { products, addProduct, updateProduct, recarregarProdutos } = useCatalogo();
  const { reler, esperarDesenho } = useRelerProdutos(products, recarregarProdutos);

  const [linhas, setLinhas] = useState(() => [novaLinha(nomeInicial)]);
  const [vendeAvulso, setVendeAvulso] = useState(true);
  const [vaiParaCozinha, setVaiParaCozinha] = useState(true);
  const [categoria, setCategoria] = useState(categorias[0] ?? "");
  const [salvando, setSalvando] = useState(false);
  // A frase das linhas que o banco recusou (nada foi gravado nelas).
  const [falha, setFalha] = useState(null);
  // Os cadastros que ficaram sem resposta do banco, e se nasceram como Insumo.
  // A frase conta só os que ainda têm a linha no painel.
  const [aviso, setAviso] = useState(null);
  // Segundo ajuste da revisão da rodada 300: o erro da releitura que falhou no
  // Cadastrar (o toque é respondido, em vez de a tela ficar igual), e os nomes
  // dos produtos gravados sem resposta cuja linha foi tirada.
  const [conferencia, setConferencia] = useState(null);
  const [foraDoGrupo, setForaDoGrupo] = useState([]);

  // Ajuste 3 da integração: os cadastros sem resposta, com os ids da lista de
  // antes da tentativa. O Cadastrar seguinte, ou a releitura que a internet de
  // volta dispara, procura na lista relida o produto que cada um pode ter gravado.
  const semResposta = useRef(null);
  // Os produtos achados na lista relida cuja linha mudou depois da tentativa (o
  // nome corrigido): pela chave da linha. O Cadastrar grava a mudança neles antes
  // de pô-los no grupo, sem cadastrar outro (segundo ajuste da revisão da 300).
  const jaCadastrados = useRef(new Map());
  // Um Cadastrar em curso: a conferência que vem da releitura espera por ele.
  const ocupado = useRef(false);
  const montado = useRef(true);
  useEffect(() => {
    montado.current = true;
    return () => { montado.current = false; };
  }, []);
  // A conferência que vem da releitura roda fora do desenho: usa o grupo e as
  // linhas de agora, e não os do Cadastrar que ficou sem resposta.
  const opcoes = { vendeAvulso, categoria, vaiParaCozinha };
  const atuais = useRef({ linhas, opcoes, onCriados, onCancelar });
  useLayoutEffect(() => {
    atuais.current = { linhas, opcoes, onCriados, onCancelar };
  });

  const alterar = (i, patch) => setLinhas(linhas.map((l, n) => (n === i ? { ...l, ...patch } : l)));
  const remover = (i) => setLinhas(linhas.length === 1 ? [novaLinha()] : linhas.filter((_, n) => n !== i));
  const acrescentar = () => setLinhas([...linhas, novaLinha()]);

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
  // Cadastrar em curso: o produto achado entra no grupo e a linha sai. O que
  // não foi achado fica para o Cadastrar seguinte, que relê de novo antes (esta
  // releitura pode ter vindo antes de o banco terminar de gravar).
  // Segundo ajuste da revisão da rodada 300: só entra sozinho o produto cuja
  // linha está como foi tentada. A linha mudada (o nome corrigido) espera o
  // Cadastrar, que grava a mudança antes; a linha tirada não entra, e a tela diz
  // que o produto ficou fora do grupo, sem fechar o painel.
  const conferirDepoisDaReleitura = async () => {
    if (!montado.current) return;
    setConferencia(null);
    const alvo = semResposta.current;
    if (ocupado.current || !alvo) return;
    const produtos = await esperarDesenho();
    if (!montado.current || ocupado.current || semResposta.current !== alvo) return;
    const { achados } = conferirCadastrosSemResposta({ ...alvo, produtos });
    if (achados.length === 0) return;
    const { linhas: linhasAgora, opcoes: opcoesAgora, onCriados: entregar, onCancelar: fechar } = atuais.current;
    const linhaDe = casarComAsLinhas(achados.map((a) => a.pendente), linhasAgora.filter((l) => l.nome.trim()));
    const entram = [];
    const saem = new Set();
    const fora = [];
    for (const { pendente, produto } of achados) {
      const linha = linhaDe.get(pendente);
      if (!linha) fora.push(produto.name);
      else if (mudancasNoProduto(produto, produtoDaLinha(linha, opcoesAgora))) jaCadastrados.current.set(linha.chave, produto);
      else { entram.push(produto); saem.add(linha); }
    }
    const resolvidos = new Set(achados.map((a) => a.pendente));
    const pendentes = alvo.pendentes.filter((p) => !resolvidos.has(p));
    const idsAntes = new Set(alvo.idsAntes);
    for (const { produto } of achados) idsAntes.add(String(produto.id));
    semResposta.current = pendentes.length > 0 ? { ...alvo, idsAntes, pendentes } : null;
    setAviso(pendentes.length > 0 ? { pendentes, insumo: alvo.insumo } : null);
    if (fora.length > 0) setForaDoGrupo((antes) => [...antes, ...fora]);
    if (entram.length === 0) return;
    entregar(entram);
    const restantes = linhasAgora.filter((l) => !saem.has(l));
    if (restantes.some((l) => l.nome.trim())) setLinhas(restantes);
    else if (fora.length > 0) setLinhas([novaLinha()]);
    else fechar();
  };

  const criar = async () => {
    if (!podeCriar) return;
    ocupado.current = true;
    setSalvando(true);
    setConferencia(null);
    setForaDoGrupo([]);

    let lista = products;
    const fora = [];
    // O que a tentativa anterior gravou sem resposta entra no grupo sem um
    // segundo cadastro (ajuste 3 da integração).
    const anterior = semResposta.current;
    if (anterior) {
      const { error: erroDaReleitura, produtos } = await reler();
      if (erroDaReleitura) {
        // Sem a lista relida não dá para saber se a tentativa anterior gravou:
        // nada é cadastrado, e a frase diz por quê (segundo ajuste da revisão).
        ocupado.current = false;
        setSalvando(false);
        setConferencia(erroDaReleitura);
        return;
      }
      lista = produtos;
      const { achados } = conferirCadastrosSemResposta({ ...anterior, produtos });
      semResposta.current = null;
      setAviso(null);
      const linhaDe = casarComAsLinhas(achados.map((a) => a.pendente), preenchidas);
      for (const { pendente, produto } of achados) {
        const linha = linhaDe.get(pendente);
        if (linha) jaCadastrados.current.set(linha.chave, produto);
        else fora.push(produto.name);
      }
    }
    setFalha(null);

    // Os produtos já cadastrados (gravados sem resposta e achados na lista
    // relida) entram no grupo como a linha está agora: a mudança feita entre as
    // tentativas (o nome corrigido) é gravada neles antes, sem cadastrar outro.
    // A linha tirada não entra.
    const chaves = new Set(preenchidas.map((l) => l.chave));
    for (const [chave, produto] of jaCadastrados.current) {
      if (chaves.has(chave)) continue;
      jaCadastrados.current.delete(chave);
      fora.push(produto.name);
    }
    const jaGravados = [];
    const entregues = new Set();
    const naoAjustados = [];
    let recusaDoAjuste = null;
    for (const linha of preenchidas) {
      const achado = jaCadastrados.current.get(linha.chave);
      if (!achado) continue;
      const produto = lista.find((p) => String(p.id) === String(achado.id));
      if (!produto) {
        // Saiu da lista (excluído por alguém): a linha é cadastrada.
        jaCadastrados.current.delete(linha.chave);
        continue;
      }
      const mudancas = mudancasNoProduto(produto, produtoDaLinha(linha, opcoes));
      if (mudancas) {
        const { error } = await updateProduct(produto.id, mudancas);
        if (error) {
          naoAjustados.push(linha);
          recusaDoAjuste = recusaDoAjuste ?? fraseDaRecusa(error, { composta: true });
          continue;
        }
      }
      jaGravados.push(mudancas ? { ...produto, ...mudancas } : produto);
      entregues.add(linha);
      jaCadastrados.current.delete(linha.chave);
    }
    // O que não deu para ajustar continua em jaCadastrados: a linha fica, e não é
    // cadastrada de novo.
    const aCadastrar = preenchidas.filter((l) => !entregues.has(l) && !naoAjustados.includes(l));

    const idsAntes = idsDosProdutos(lista);
    const criados = [];
    const falharam = [];
    // Sem resposta do banco (ajuste 2 da integração): o produto pode ter sido
    // gravado e só a resposta se perdeu.
    const semRespostaAgora = [];
    let recusa = null;
    for (const linha of aCadastrar) {
      const produto = produtoDaLinha(linha, opcoes);
      const { data, error } = await addProduct({ ...produto, active: true });
      if (!error && data) {
        criados.push(data);
        continue;
      }
      const frase = fraseDaRecusa(error);
      if (!frase && isErroDeRede(error)) {
        // O preço tentado também é conferido na lista relida (segundo ajuste da
        // revisão): outro aparelho pode ter cadastrado o mesmo nome.
        semRespostaAgora.push({ nome: produto.name, categoria: produto.category, preco: produto.price, chave: linha.chave });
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
    if (fora.length > 0) setForaDoGrupo(fora);
    if (semRespostaAgora.length > 0) {
      // O que ficou sem resposta pode estar gravado: a lista é relida, e o
      // produto que não estava nela antes, com o mesmo nome, a mesma categoria e
      // o mesmo preço, é o gravado. Os cadastrados agora não contam.
      const ids = new Set(idsAntes);
      for (const p of criados) ids.add(String(p.id));
      semResposta.current = { idsAntes: ids, pendentes: semRespostaAgora, insumo: !vendeAvulso };
      setAviso({ pendentes: semRespostaAgora, insumo: !vendeAvulso });
      relerAteDarCerto(recarregarProdutos, conferirDepoisDaReleitura);
    }
    const ficam = preenchidas.filter((l) =>
      falharam.includes(l) || naoAjustados.includes(l) || semRespostaAgora.some((s) => s.chave === l.chave));
    if (ficam.length > 0) {
      setLinhas(ficam);
      const frases = [];
      if (falharam.length > 0) {
        // Rodada 300: a recusa a quem perdeu o cargo de gestão não se resolve
        // tentando de novo (o catálogo já pediu a releitura do cadastro). A da
        // mensalidade também não, e tem a frase dela (ajuste da revisão). O resto
        // é o banco que respondeu recusando: nada foi gravado.
        const oQueFazer = recusa ?? "Tente de novo.";
        frases.push(falharam.length === 1
          ? `Não deu para cadastrar este produto. ${oQueFazer}`
          : `Não deu para cadastrar ${falharam.length} produtos. ${oQueFazer}`);
      }
      if (naoAjustados.length > 0) frases.push(jaCadastradosSemAjuste(naoAjustados.length, recusaDoAjuste));
      setFalha(frases.length > 0 ? frases.join(" ") : null);
      return;
    }
    // O produto da linha tirada ficou fora do grupo: o painel fica aberto, vazio,
    // para a pessoa ler onde ele está.
    if (fora.length > 0) {
      setLinhas([novaLinha()]);
      return;
    }
    onCancelar();
  };

  // Os cadastros sem resposta que ainda têm a linha no painel: a linha tirada não
  // entra no grupo, e a frase não fala dela.
  const quantosSemResposta = aviso
    ? [...casarComAsLinhas(aviso.pendentes, preenchidas).values()].filter(Boolean).length
    : 0;
  const fraseDaConferencia = conferencia
    ? conferenciaQueFalhouNoGrupo(conferencia, quantosSemResposta, { insumo: aviso?.insumo })
    : null;
  const fraseDoAviso = !fraseDaConferencia && quantosSemResposta > 0
    ? semRespostaNoProdutoDoGrupo(quantosSemResposta, { insumo: aviso.insumo })
    : null;
  const erro = [falha, fraseDaConferencia, fraseDoAviso, foraDoGrupo.length > 0 ? gravadosForaDoGrupo(foraDoGrupo) : null]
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
