import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useCatalogo } from "@/context/AppContext";
import {
  conferenciaQueFalhouNoGrupo, fraseDaRecusa, gravadosEsperandoOCadastrar, gravadosForaDoGrupo, jaCadastradosSemAjuste,
  semRespostaNoProdutoDoGrupo,
} from "@/features/cardapio/regras/recusaDeAcesso";
import {
  CHAVE_DO_CADASTRO, cadastroJaGravado, conferirCadastrosSemResposta, idsDosProdutos, novaChaveDoCadastro,
} from "@/features/cardapio/regras/cadastroSemResposta";
import { chaveDoCadastroVaiAoBanco } from "@/features/cardapio/dados/produtos";
import {
  arredondarPreco, centavosDoPreco, fraseDoPrecoGrandeDemais, precoGrandeDemais,
} from "@/features/cardapio/regras/arredondarPreco";
import { completarPelaChave, useRelerProdutos } from "@/features/cardapio/hooks/useRelerProdutos";
import { isErroDeRede } from "@/lib/offline/rede";
import { LuPlus, LuX, LuCircleAlert } from "react-icons/lu";
import CampoDinheiro from "@/components/shared/CampoDinheiro";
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
 *
 * O produto gravado sem resposta do banco (ajustes 2 e 3 da integração das
 * rodadas 298, 299 e 300, e o segundo ajuste da revisão) pode ter sido gravado: o
 * banco gera o id, e cadastrar de novo o repetiria. Ajuste 4 da integração: a tela
 * guarda uma lista só de CANDIDATOS, cada um com a chave da linha da tentativa, o
 * nome, a categoria e o preço tentados, os ids da lista deste aparelho antes da
 * tentativa, e o produto quando a lista relida o acha. Um candidato só sai da
 * lista quando entra no grupo, quando a pessoa fecha o painel (o Cancelar, depois
 * de a frase dizer onde ele está), ou quando a lista relida no Cadastrar mostra que
 * ele não foi gravado (e a linha dele é cadastrada de novo). Antes eram três
 * guardados soltos (os sem resposta, os achados por chave e os nomes de fora do
 * grupo), e cada um esquecia o produto num caso diferente.
 *
 * Ajuste 5 da integração (a revisão do e52815b9), com o desenho de cima mantido: o
 * produto que já entrou no grupo não serve a outro candidato, e o candidato sem
 * produto e sem linha não segura o painel aberto. Ajuste 6 (a revisão do 734fac2a): a
 * linha que casou com um candidato pelo nome continua ligada a ele só pelo nome, como
 * no 323ca85b. Com o nome mudado, a ligação se perde: o Cadastrar cadastra a linha
 * como um produto novo, e o candidato fica fora do grupo, com a frase. (Até a rodada
 * 336, a exceção era o ajuste recusado no Cadastrar, que passava a chave para a
 * linha; ver abaixo.) Renomear calado
 * um produto já gravado é pior do que o produto repetido que a tela anuncia.
 *
 * Rodada 336 (TD093, migration 20270514): cada linha tem uma chave da tentativa
 * (`cadastro`, um uuid) que vai junto com o cadastro, a mesma em toda tentativa da
 * linha, e o banco a guarda. O produto gravado sem resposta é achado pela chave
 * (`conferirCadastrosSemResposta`), e o igual cadastrado por outro aparelho não
 * entra mais no grupo no lugar dele; a linha do candidato que a lista relida não tem
 * é cadastrada de novo com a chave dele, e o banco recusa a repetida (23505) se a
 * primeira tentativa foi gravada depois da releitura. Sem a coluna no banco, a procura
 * recua para o nome. Com isso, o ajuste recusado não passa mais a chave da linha da
 * tentativa para a linha escrita de novo (resíduo P1): ela fica no painel ligada ao
 * candidato pelo nome, como as outras escritas de novo. E o candidato sem linha e sem
 * produto não segura o Cadastrar das outras linhas quando a releitura falha.
 */

// Categoria de sistema para o que não é item de cardápio (ver
// src/lib/categoriasProduto.js).
const CATEGORIA_INTERNA = "Insumo";

// Cada linha tem uma chave que não muda quando a pessoa a edita: é por ela que o
// candidato reconhece a linha depois, mesmo com o nome corrigido ou apagado. E a chave
// da tentativa (`cadastro`, rodada 336), que vai ao banco com o cadastro da linha.
let ultimaChave = 0;
const novaLinha = (nome = "") => ({ chave: ++ultimaChave, cadastro: novaChaveDoCadastro(), nome, preco: "" });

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
 * A linha de cada candidato, cada linha servindo a um só: (1) a linha da tentativa
 * (pela chave), com nome; (2) uma linha com o nome tentado, o nome gravado ou o
 * nome que a linha tinha quando foi tirada (a pessoa tirou e escreveu de novo);
 * (3) a linha da tentativa sem nome (a pessoa apagou o nome para reescrever). Sem
 * nenhuma, a linha foi tirada. O nome vem antes da linha sem nome para o nome
 * escrito numa linha nova não virar um segundo cadastro.
 *
 * @returns {Map<object, object|null>}
 */
function casarComAsLinhas(candidatos, linhas) {
  const livres = new Set(linhas);
  const linhaDe = new Map();
  const tomar = (candidato, linha) => { linhaDe.set(candidato, linha); livres.delete(linha); };
  for (const c of candidatos) {
    const linha = linhas.find((l) => livres.has(l) && l.chave === c.chave && l.nome.trim());
    if (linha) tomar(c, linha);
  }
  for (const c of candidatos) {
    if (linhaDe.has(c)) continue;
    const nomes = new Set([c.nome, c.produto?.name, c.nomeDaLinha].filter(Boolean).map(nomeComparavel));
    const linha = linhas.find((l) => livres.has(l) && l.nome.trim() && nomes.has(nomeComparavel(l.nome)));
    if (linha) tomar(c, linha);
  }
  for (const c of candidatos) {
    if (linhaDe.has(c)) continue;
    const linha = linhas.find((l) => livres.has(l) && l.chave === c.chave);
    if (linha) tomar(c, linha);
    else linhaDe.set(c, null);
  }
  return linhaDe;
}

/**
 * Os candidatos com o produto que a lista relida tem para cada um que ainda não
 * tinha (cada um com os ids de antes da sua tentativa); o produto que um candidato
 * já tomou não serve a outro, nem o que este painel já entregou ao grupo
 * (`entregues`, ajuste 5 da integração: o candidato que entrou no grupo sai da
 * lista, e o produto dele ficava livre para o outro candidato da mesma tentativa).
 * Os não achados continuam sem produto.
 */
function acharOsGravados(candidatos, produtos, entregues) {
  const tomados = new Set(entregues);
  for (const c of candidatos) if (c.produto) tomados.add(String(c.produto.id));
  const { achados } = conferirCadastrosSemResposta({ tomados, produtos, pendentes: candidatos.filter((c) => !c.produto) });
  const achadoDe = new Map(achados.map((a) => [a.pendente, a.produto]));
  return candidatos.map((c) => (achadoDe.has(c) ? { ...c, produto: achadoDe.get(c) } : c));
}

/** O produto como a linha manda cadastrar, com as chaves do painel de agora. */
function produtoDaLinha(linha, { vendeAvulso, categoria, vaiParaCozinha }) {
  return {
    name: linha.nome.trim(),
    // Com duas casas, como o banco grava (ajuste 4 da integração): é esse o preço
    // tentado que a conferência compara.
    price: vendeAvulso ? arredondarPreco(linha.preco) : 0,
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
  if (centavosDoPreco(produto.price) !== centavosDoPreco(alvo.price)) mudancas.price = alvo.price;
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
  // A frase das linhas que o banco recusou (nada foi gravado nelas) e das que não
  // deu para ajustar.
  const [falha, setFalha] = useState(null);
  // Segundo ajuste da revisão da rodada 300: o erro da releitura que falhou no
  // Cadastrar (o toque é respondido, em vez de a tela ficar igual).
  const [conferencia, setConferencia] = useState(null);

  // Ajuste 4 da integração: os candidatos (ver o comentário do topo). A conferência
  // que vem da releitura roda fora do desenho e lê a lista de agora pelo ref; a
  // tela desenha a cópia do estado.
  const [candidatos, setCandidatosNaTela] = useState([]);
  const candidatosAgora = useRef([]);
  const mudarCandidatos = (novos) => {
    candidatosAgora.current = novos;
    setCandidatosNaTela(novos);
  };
  // Ajuste 5 da integração: os ids que este painel já entregou ao grupo, pela
  // releitura e pelo Cadastrar. Não servem a outro candidato.
  const entregues = useRef(new Set());
  const entregarAoGrupo = (entregar, produtos) => {
    for (const p of produtos) entregues.current.add(String(p.id));
    entregar(produtos);
  };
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

  // A edição não muda a quem a linha está ligada. A linha casada com um candidato pelo
  // nome continua ligada só enquanto o nome for igual (ajuste 6 da integração: o
  // ajuste 5 passava a chave dela para o candidato na primeira tecla, e a linha nova a
  // caminho de outro nome que começa igual entrava no grupo sozinha na releitura, ou
  // renomeava no Cadastrar o produto gravado, o que a pessoa não pediu).
  const alterar = (i, patch) => setLinhas(linhas.map((l, n) => (n === i ? { ...l, ...patch } : l)));
  const remover = (i) => {
    // O candidato da linha tirada guarda o nome que ela tinha: escrito de novo numa
    // linha, o nome a acha (o nome corrigido também, e não só o tentado).
    const tirada = linhas[i];
    const nome = tirada?.nome.trim();
    if (nome && candidatosAgora.current.some((c) => c.chave === tirada.chave)) {
      mudarCandidatos(candidatosAgora.current.map((c) => (c.chave === tirada.chave ? { ...c, nomeDaLinha: nome } : c)));
    }
    setLinhas(linhas.length === 1 ? [novaLinha()] : linhas.filter((_, n) => n !== i));
  };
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
  // venda, então a exigência não vale para ele. O preço que o banco grava é o de
  // duas casas: "0.004" seria gravado zerado (ajuste 4 da integração). O preço que
  // não cabe no banco (mais de R$ 9.999.999.999,99, ou grande demais para um número
  // exato, que iria nulo) não deixa cadastrar, e a tela diz o que fazer (ajuste 5).
  const grandeDemais = vendeAvulso ? preenchidas.find((l) => precoGrandeDemais(l.preco)) : undefined;
  const fraseDoPreco = grandeDemais ? fraseDoPrecoGrandeDemais(grandeDemais.nome.trim()) : null;
  const semPreco = vendeAvulso && preenchidas.some((l) => {
    const preco = arredondarPreco(l.preco);
    return !(Number.isFinite(preco) && preco > 0);
  });
  const semCategoria = vendeAvulso && !categoria.trim();
  const podeCriar = preenchidas.length > 0 && !grandeDemais && !semPreco && !semCategoria && !salvando;

  // Logo depois da releitura que deu certo, com o painel aberto e sem um
  // Cadastrar em curso: só entra no grupo sozinho o produto achado cuja linha da
  // tentativa (a mesma chave) está como foi tentada, e a linha sai. O resto espera o
  // Cadastrar, que relê de novo antes o que não foi achado (esta releitura pode ter
  // vindo antes de o banco terminar de gravar): a linha da tentativa mudada (o nome
  // corrigido, o nome apagado para reescrever), porque a pessoa pode estar no meio
  // da digitação e o toque é a confirmação; a linha nova casada pelo nome, mesmo com
  // o nome igual ao gravado, porque pode estar a caminho de outro nome que começa
  // igual ("Coca " a caminho de "Coca zero", ajuste 6 da integração), e ela só fica
  // ligada ao produto enquanto o nome for igual; e o produto da linha tirada, que
  // fica lembrado, fora do grupo, com a frase dizendo onde está.
  const conferirDepoisDaReleitura = async () => {
    if (!montado.current) return;
    setConferencia(null);
    if (ocupado.current || !candidatosAgora.current.some((c) => !c.produto)) return;
    const relida = await esperarDesenho();
    if (!montado.current || ocupado.current) return;
    // Ajuste da revisão da rodada 336 (ponto 3): o da tentativa que a lista relida não
    // traz (a loja com mais de 1000 produtos) é lido pela chave. Sem a leitura, a
    // procura fica com a lista relida, e o Cadastrar confere de novo.
    const { produtos: completa } = await completarPelaChave(relida, candidatosAgora.current.filter((c) => !c.produto));
    if (!montado.current || ocupado.current) return;
    const depois = acharOsGravados(candidatosAgora.current, completa ?? relida, entregues.current);
    const { linhas: linhasAgora, opcoes: opcoesAgora, onCriados: entregar, onCancelar: fechar } = atuais.current;
    const linhaDe = casarComAsLinhas(depois, linhasAgora);
    const entram = [];
    const saem = new Set();
    const ficam = [];
    for (const c of depois) {
      const linha = linhaDe.get(c);
      // O nome com espaço sobrando é o de quem ainda digita ("Coca " a caminho de
      // "Coca zero"): conta como mexido, e o gravado espera o Cadastrar.
      const comoFoiTentada = c.produto && linha && linha.chave === c.chave
        && linha.nome === linha.nome.trim()
        && !mudancasNoProduto(c.produto, produtoDaLinha(linha, opcoesAgora));
      if (comoFoiTentada) { entram.push(c.produto); saem.add(linha); } else ficam.push(c);
    }
    mudarCandidatos(ficam);
    if (entram.length === 0) return;
    entregarAoGrupo(entregar, entram);
    const restantes = linhasAgora.filter((l) => !saem.has(l));
    // Ajuste 5 da integração: o candidato sem produto e sem linha (a linha tirada, e a
    // releitura não o achou) não tem frase nem linha a esperar, e não segura o painel
    // aberto: fica lembrado enquanto o painel estiver aberto por outro motivo.
    const seguram = ficam.some((c) => c.produto || linhaDe.get(c));
    if (restantes.some((l) => l.nome.trim())) setLinhas(restantes);
    else if (seguram) setLinhas(restantes.length > 0 ? restantes : [novaLinha()]);
    else fechar();
  };

  const criar = async () => {
    if (!podeCriar) return;
    ocupado.current = true;
    setSalvando(true);
    setConferencia(null);

    let lista = products;
    let lembrados = candidatosAgora.current.map((c) => ({ ...c, ajusteFalhou: false }));
    // Os candidatos que a lista relida não tem: a linha de cada um é cadastrada com a
    // chave da tentativa dele (rodada 336).
    let naoAchados = [];
    // O que a tentativa anterior pode ter gravado sem resposta é conferido na lista
    // relida antes de cadastrar (ajuste 3 da integração).
    if (lembrados.some((c) => !c.produto)) {
      // Ajuste da revisão da rodada 336 (ponto 3): a lista relida leva também o produto
      // de cada chave que ela não traz (a loja com mais de 1000 produtos), lido pela
      // chave; a leitura que falha conta como a releitura que falha.
      const { error: erroDaReleitura, produtos } = await reler(lembrados);
      if (erroDaReleitura) {
        // Sem a lista relida não dá para saber se a tentativa anterior gravou: a linha
        // dela (a da tentativa, ou uma com o mesmo nome) não é cadastrada, e a frase diz
        // por quê (segundo ajuste da revisão). Rodada 336: o candidato sem linha no
        // painel não segura as outras linhas, que não são dele; ele continua lembrado.
        const semSaber = lembrados.filter((c) => !c.produto);
        const linhaDosSemSaber = casarComAsLinhas(semSaber, linhas);
        if (semSaber.some((c) => linhaDosSemSaber.get(c)?.nome.trim())) {
          ocupado.current = false;
          setSalvando(false);
          setConferencia(erroDaReleitura);
          return;
        }
      } else {
        lista = produtos;
        // O candidato que a lista relida não tem não foi gravado: sai, e a linha dele
        // é cadastrada como as outras, com a chave da tentativa dele.
        const conferidos = acharOsGravados(lembrados, produtos, entregues.current);
        naoAchados = conferidos.filter((c) => !c.produto);
        lembrados = conferidos.filter((c) => c.produto);
      }
    } else if (lembrados.length > 0) {
      // Todos já achados, e a lista não é relida. O achado pela chave que não está na
      // lista (a loja com mais de 1000 produtos) é lido de novo pela chave (ponto 3
      // do ajuste da revisão da rodada 336); sem a leitura, segue a lista de agora.
      const { error: erroDaLeitura, produtos } = await completarPelaChave(lista, lembrados);
      if (!erroDaLeitura) lista = produtos;
    }
    // O produto achado como está na lista agora; o que saiu dela (excluído neste
    // aparelho) não existe mais, e a linha dele é cadastrada, com a chave da tentativa
    // dele quando ele tem: se ele ainda existe (a leitura pela chave falhou), o banco
    // recusa a repetida. O sem produto (a releitura falhou, e ele não tem linha com
    // nome) fica como está.
    lembrados = lembrados.flatMap((c) => {
      if (!c.produto) return [c];
      const atual = lista.find((p) => String(p.id) === String(c.produto.id));
      if (atual) return [{ ...c, produto: atual }];
      if (c.chaveDoCadastro) naoAchados.push(c);
      return [];
    });
    setFalha(null);

    // Cada linha com nome é casada com um candidato antes de cadastrar: achando, o
    // produto achado entra no grupo como a linha está agora (a mudança feita entre
    // as tentativas é gravada nele antes), sem um segundo cadastro.
    const linhaDe = casarComAsLinhas(lembrados, linhas);
    const candidatoDaLinha = new Map();
    for (const [c, linha] of linhaDe) if (c.produto && linha && linha.nome.trim()) candidatoDaLinha.set(linha, c);
    const jaGravados = [];
    const entrou = new Set();
    const naoAjustados = [];
    let recusaDoAjuste = null;
    for (const linha of preenchidas) {
      const c = candidatoDaLinha.get(linha);
      if (!c) continue;
      const mudancas = mudancasNoProduto(c.produto, produtoDaLinha(linha, opcoes));
      if (mudancas) {
        const { error } = await updateProduct(c.produto.id, mudancas);
        if (error) {
          // Continua lembrado, e a linha fica no painel, sem ser cadastrada de novo.
          // Rodada 336 (resíduo P1): a chave da linha da tentativa não passa mais para
          // a linha escrita de novo; ela continua ligada ao candidato pelo nome, e com
          // outro nome é outro produto, como toda linha escrita de novo.
          naoAjustados.push(linha);
          recusaDoAjuste = recusaDoAjuste ?? fraseDaRecusa(error, { composta: true });
          c.ajusteFalhou = true;
          continue;
        }
      }
      jaGravados.push(mudancas ? { ...c.produto, ...mudancas } : c.produto);
      entrou.add(c);
    }
    const aCadastrar = preenchidas.filter((l) => !candidatoDaLinha.has(l));
    // A linha do candidato que a lista relida não tem (a da tentativa, ou uma escrita
    // de novo com o mesmo nome) vai com a chave da tentativa dele (rodada 336): se o
    // banco terminou de gravá-la depois da releitura, recusa a repetida, e nada é
    // cadastrado duas vezes.
    const chaveDaLinha = new Map();
    for (const [c, linha] of casarComAsLinhas(naoAchados, aCadastrar)) {
      if (linha && c.chaveDoCadastro) chaveDaLinha.set(linha, c.chaveDoCadastro);
    }

    const idsAntes = idsDosProdutos(lista);
    const criados = [];
    const falharam = [];
    // Sem resposta do banco (ajuste 2 da integração): o produto pode ter sido
    // gravado e só a resposta se perdeu. Vira candidato.
    const novos = [];
    let recusa = null;
    for (const linha of aCadastrar) {
      const produto = produtoDaLinha(linha, opcoes);
      const chaveDoCadastro = chaveDaLinha.get(linha) ?? linha.cadastro;
      const { data, error } = await addProduct({ ...produto, active: true, [CHAVE_DO_CADASTRO]: chaveDoCadastro });
      if (!error && data) {
        criados.push(data);
        continue;
      }
      const frase = fraseDaRecusa(error);
      // A chave repetida (rodada 336): a tentativa já estava gravada, e a releitura que
      // vem a seguir a acha pela chave, como na falta de resposta.
      if (!frase && (isErroDeRede(error) || cadastroJaGravado(error))) {
        // Sem a chave no banco, o preço tentado também é conferido na lista relida
        // (segundo ajuste da revisão): outro aparelho pode ter cadastrado o mesmo nome.
        novos.push({
          chave: linha.chave,
          chaveDoCadastro: chaveDoCadastroVaiAoBanco() ? chaveDoCadastro : null,
          nome: produto.name,
          categoria: produto.category,
          preco: produto.price,
          produto: null,
        });
        continue;
      }
      falharam.push(linha);
      recusa = recusa ?? frase;
    }
    if (novos.length > 0) {
      // Os cadastrados agora não contam como o produto de um candidato.
      const ids = new Set(idsAntes);
      for (const p of criados) ids.add(String(p.id));
      for (const n of novos) n.idsAntes = ids;
    }

    ocupado.current = false;
    setSalvando(false);
    const ficamLembrados = [...lembrados.filter((c) => !entrou.has(c)), ...novos];
    mudarCandidatos(ficamLembrados);
    // Os que deram certo entram no grupo mesmo se outro falhou — refazer o
    // que já funcionou seria criar produto repetido. Os achados na lista relida
    // entram junto, numa entrega só.
    const entram = [...jaGravados, ...criados];
    if (entram.length > 0) entregarAoGrupo(onCriados, entram);
    // O que ficou sem resposta pode estar gravado: a lista é relida, e o produto
    // com a chave da tentativa (ou, sem a chave no banco, o que não estava nela antes,
    // com o mesmo nome, a mesma categoria e o mesmo preço) é o gravado.
    if (novos.length > 0) relerAteDarCerto(recarregarProdutos, conferirDepoisDaReleitura);

    // Ficam as linhas que falharam, as que não deu para ajustar e as dos candidatos
    // que ficaram (a sem resposta e a linha sem nome de um produto achado).
    const chavesLembradas = new Set(ficamLembrados.map((c) => c.chave));
    const ficam = linhas.filter((l) => falharam.includes(l) || naoAjustados.includes(l) || chavesLembradas.has(l.chave));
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
    // Um produto gravado que ficou fora do grupo continua lembrado: o painel fica
    // aberto, vazio, para a pessoa ler onde ele está e poder pô-lo no grupo. O
    // candidato sem produto e sem linha não segura o painel (ajuste 5 da integração).
    if (ficamLembrados.some((c) => c.produto)) {
      setLinhas([novaLinha()]);
      return;
    }
    onCancelar();
  };

  // A frase diz o que é verdade de cada candidato. Os sem resposta que ainda têm a
  // linha no painel: não se sabe se foram gravados. Os achados com a linha mudada:
  // já foram gravados e esperam o Cadastrar. Os achados sem linha: ficaram fora do
  // grupo. O sem resposta cuja linha foi tirada não tem frase até ser achado.
  const linhaDosCandidatos = casarComAsLinhas(candidatos, linhas);
  const linhaDe = (c) => linhaDosCandidatos.get(c);
  const semSaber = candidatos.filter((c) => !c.produto && linhaDe(c));
  const insumo = semSaber.some((c) => c.categoria === CATEGORIA_INTERNA);
  const esperando = candidatos.filter((c) => c.produto && linhaDe(c) && !c.ajusteFalhou);
  const esperandoComNome = esperando.filter((c) => linhaDe(c).nome.trim()).map((c) => c.produto.name);
  const esperandoSemNome = esperando.filter((c) => !linhaDe(c).nome.trim()).map((c) => c.produto.name);
  const fora = candidatos.filter((c) => c.produto && !linhaDe(c)).map((c) => c.produto.name);
  const fraseDaConferencia = conferencia
    ? conferenciaQueFalhouNoGrupo(conferencia, semSaber.length, { insumo })
    : null;
  const fraseDoAviso = !fraseDaConferencia && semSaber.length > 0
    ? semRespostaNoProdutoDoGrupo(semSaber.length, { insumo })
    : null;
  const erro = [
    fraseDoPreco,
    falha,
    fraseDaConferencia,
    fraseDoAviso,
    esperandoComNome.length > 0 ? gravadosEsperandoOCadastrar(esperandoComNome) : null,
    esperandoSemNome.length > 0 ? gravadosEsperandoOCadastrar(esperandoSemNome, { semNome: true }) : null,
    fora.length > 0 ? gravadosForaDoGrupo(fora) : null,
  ].filter(Boolean).join(" ");

  return (
    <div className="novos-produtos">
      <div className="novos-produtos__titulo">Cadastrar produto novo</div>
      <p className="novos-produtos__ajuda">
        Escreva um por linha, eles são criados de verdade e já entram neste grupo.
      </p>

      <div className="novos-produtos__linhas">
        {linhas.map((linha, i) => {
          // O preço é o campo de dinheiro (rodada 330): a linha guarda o número
          // lido, e a frase do que não dá para entender vem debaixo da linha.
          const linhaDeCampos = (campoPreco) => (
            <div className="novos-produtos__linha">
              <input
                value={linha.nome}
                onChange={(e) => alterar(i, { nome: e.target.value })}
                onKeyDown={aoTeclar(i)}
                placeholder="Nome do produto"
                maxLength={120}
                className="novos-produtos__nome"
              />
              {campoPreco && (
                <div className="novos-produtos__preco-campo">
                  <span className="novos-produtos__cifrao">R$</span>
                  {campoPreco}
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
          );
          return (
            <Fragment key={linha.chave}>
              {vendeAvulso ? (
                <CampoDinheiro
                  valor={linha.preco}
                  onValor={(v) => alterar(i, { preco: v })}
                  onKeyDown={aoTeclar(i)}
                  placeholder="0,00"
                  aria-label={`Preço de ${linha.nome.trim() || "produto novo"}`}
                  className="novos-produtos__preco"
                >
                  {(campo, aviso) => <>{linhaDeCampos(campo)}{aviso}</>}
                </CampoDinheiro>
              ) : linhaDeCampos(null)}
            </Fragment>
          );
        })}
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
            fraseDoPreco ?? (semPreco ? "Falta o preço de algum produto, ou ele não está escrito como valor"
              : semCategoria ? "Escolha a categoria"
                : preenchidas.length === 0 ? "Escreva ao menos um nome"
                  : undefined)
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
