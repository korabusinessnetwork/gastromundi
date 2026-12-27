import { useEffect, useMemo, useState, useRef } from "react";
import { createPortal } from "react-dom";
import { logAction } from "@/features/auditoria/dados/logger";
import C from "@/constants/colors";
import { varColor } from "@/lib/tema";
import { LuPencil, LuTrash2, LuX, LuCheck, LuImage, LuImages, LuUpload, LuRefreshCw, LuTriangleAlert, LuPlus } from "react-icons/lu";
import {
  salvarProdutoDelivery, formatarReais
} from "@/features/delivery/deliveryAdmin";
import { enviarFotoProduto, copiarFotoParaProduto, ACCEPT_IMAGEM } from "@/features/delivery/dados/deliveryFotos";
import { useGaleriaFotos } from "@/features/delivery/hooks/useGaleriaFotos";
import { fecharAoClicarFora } from "@/lib/overlayFechar";
import { desvincularGrupoProduto, listarBibliotecaGrupos, vincularGrupoProduto } from "@/features/delivery/dados/admin";
import NovoGrupoExtrasInline from "@/features/delivery/desktop/NovoGrupoExtrasInline";
import { srcDaFoto } from "@/features/delivery/regras/fotoDoDelivery";
import { fraseDoSalvarDoProduto } from "@/features/delivery/regras/fraseDoProdutoDoDelivery";
import {
  CHAVE_DO_CADASTRO, cadastroJaGravado, conferirCadastrosSemResposta, idsDosProdutos, novaChaveDoCadastro,
} from "@/features/cardapio/regras/cadastroSemResposta";
import { chaveDoCadastroVaiAoBanco } from "@/features/cardapio/dados/produtos";
import { arredondarPreco, fraseDoPrecoGrandeDemais, precoGrandeDemais } from "@/features/cardapio/regras/arredondarPreco";
import CampoDinheiro from "@/components/shared/CampoDinheiro";
import { valorGuardado } from "@/lib/dinheiroDigitado";
import { fraseDaRecusa } from "@/features/cardapio/regras/recusaDeAcesso";
import { useRelerProdutos } from "@/features/cardapio/hooks/useRelerProdutos";
import { isErroDeRede } from "@/lib/offline/rede";

// Modal criar/editar item do delivery.
// Addon: só a camada de delivery (foto/descrição/disponível/ordem) —
//   nome/preço vêm do PDV e aparecem só para referência.
// Standalone: nome/preço/categoria + a camada de delivery, tudo junto.
export default function ModalProduto({
  modo, item, ehAddon, products, tenant, currentUser, addProduct, updateProduct, recarregarProdutos, aviso, onFechar, onSalvo, onReler,
}) {
  const prod = item?.produto || null;
  const [nome, setNome] = useState(prod?.name || "");
  // O campo de dinheiro (rodada 330): número, vazio (null) ou NaN; o preço do
  // banco entra como veio.
  const [preco, setPreco] = useState(prod?.price ?? null);
  const [categoria, setCategoria] = useState(prod?.category || "");
  const [descricao, setDescricao] = useState(item?.descricao || "");
  // Foto: a URL já gravada (edição) e, quando o dono escolhe uma nova, o
  // File local + a prévia (object URL). O upload só acontece no salvar,
  // quando o produto_id já existe (standalone "novo" cria o produto antes).
  const [fotoUrl, setFotoUrl] = useState(item?.foto_url || "");
  const [fotoFile, setFotoFile] = useState(null);
  const [fotoPreview, setFotoPreview] = useState("");
  // Foto escolhida da GALERIA (path de origem no bucket). Copiamos para o
  // slot do produto só no salvar, mantendo os produtos independentes.
  const [fotoGaleriaOrigem, setFotoGaleriaOrigem] = useState(null);
  const fotoInputRef = useRef(null);
  const fotoAlvoRef = useRef(null);
  // Extras (grupos de complemento) que aparecem NESTE produto. Antes,
  // criar o produto aqui e dar extras a ele eram duas viagens: salvava,
  // ia na aba Complementos, abria cada grupo e marcava o produto na lista
  // "aparece nestes produtos". Agora é a mesma tela, e ao criar já sai com
  // os extras ligados.
  const [biblioteca, setBiblioteca] = useState([]);
  const [carregandoExtras, setCarregandoExtras] = useState(true);
  // Biblioteca VAZIA e biblioteca que FALHOU não são a mesma coisa: vazia é
  // "ainda não existe grupo" (dá para criar um); falhou é "não sei o que
  // existe", e oferecer criar levaria o dono a duplicar um grupo que já tem.
  const [extrasIndisponiveis, setExtrasIndisponiveis] = useState(false);
  const [extras, setExtras] = useState(() => new Set());
  // Painel de criar grupo sem sair daqui. null = fechado.
  const [criandoGrupo, setCriandoGrupo] = useState(null);
  // Os vínculos como estão gravados: o salvar aplica só a DIFERENÇA, em
  // vez de apagar tudo e regravar. Regravar mexeria em vínculos que esta
  // tela nem mostrou, e cada escrita é uma chance de falhar no meio.
  // Segundo ajuste da revisão da rodada 300: começa com os de quando a janela
  // abriu e avança a cada vínculo gravado. O Salvar que termina com erro (a foto
  // ou um extra que falhou) deixa a janela aberta, e o seguinte compara com o que
  // já foi gravado, e não com o de antes.
  const extrasOriginais = useRef(new Set());

  useEffect(() => {
    let ativo = true;
    (async () => {
      const { data, error } = await listarBibliotecaGrupos();
      if (!ativo) return;
      setCarregandoExtras(false);
      // Falha aqui não trava o cadastro do produto: a seção some e o dono
      // liga os extras depois, pela aba Complementos, como sempre fez.
      if (error) { setExtrasIndisponiveis(true); return; }
      setExtrasIndisponiveis(false);
      setBiblioteca(data ?? []);
      const meus = new Set(
        (data ?? [])
          .filter((g) => (g.produtoIds ?? []).some((id) => String(id) === String(item?.produto_id)))
          .map((g) => String(g.id)),
      );
      setExtras(meus);
      extrasOriginais.current = meus;
    })();
    return () => { ativo = false; };
  }, [item?.produto_id]);

  const alternarExtra = (id) =>
    setExtras((prev) => {
      const nova = new Set(prev);
      const k = String(id);
      if (nova.has(k)) nova.delete(k);
      else nova.add(k);
      return nova;
    });

  // Disponibilidade NÃO se edita aqui — o botão mora no card, na grade.
  // O valor de agora é carregado só para o salvar não zerá-lo: o payload de
  // `salvarProdutoDelivery` é a linha inteira, então omitir o campo apagaria
  // o "indisponível" que o dono acabou de marcar na grade. Produto novo
  // nasce disponível.
  const disponivel = item?.disponivel ?? true;
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  // Ajuste da integração da rodada 298. O produto novo cadastrado neste Salvar:
  // daqui em diante o Salvar é edição dele, e a foto ou a camada do delivery
  // que falharam não levam um segundo cadastro do mesmo produto. Guarda o id e
  // o que foi gravado, para gravar de novo só se a pessoa mudou nome, preço ou
  // categoria.
  const produtoCriado = useRef(null);
  // Ajuste 3 da integração das rodadas 298 a 300: o cadastro do produto novo que
  // ficou sem resposta do banco pode ter sido gravado. Guarda os ids da lista de
  // antes dele e o nome e a categoria tentados; o Salvar seguinte relê a lista e,
  // achando um produto que não estava nela, com o mesmo nome e a mesma categoria,
  // segue como edição dele, sem chamar o cadastro de novo. A lista de antes é a
  // deste aparelho, e outro pode ter cadastrado o mesmo nome depois da carga: o
  // preço tentado também é conferido (segundo ajuste da revisão da rodada 300).
  // Rodada 336 (TD093): o cadastro leva a chave da tentativa desta janela, a mesma em
  // todo Salvar, e o produto sem resposta é achado pela chave; o igual cadastrado por
  // outro aparelho não é mais tomado, nem tem a camada do delivery regravada. Sem a
  // coluna no banco (antes da migration 20270514), a procura recua para o nome.
  const cadastroSemResposta = useRef(null);
  // Ajuste da revisão de segurança da rodada 336 (A-2): só a janela de produto novo
  // cadastra, e só ela gera a chave.
  const [chaveDoCadastro] = useState(() => (modo === "novo" ? novaChaveDoCadastro() : null));
  const { reler } = useRelerProdutos(products, recarregarProdutos);
  // O Salvar que falhou pode ter gravado alguma coisa (o cadastro sem resposta,
  // o produto sem a camada do delivery): fechar a janela relê a lista.
  const relerAoFechar = useRef(false);
  const fechar = () => {
    if (relerAoFechar.current) onReler?.();
    onFechar();
  };

  // Menu de escolha (clicar na foto) + modal da galeria.
  const {
    menuFotoAberto, menuPos, alternarMenuFoto, fecharMenuFoto,
    galeriaAberta, galeriaFotos, galeriaCarregando, galeriaErro, abrirGaleria, fecharGaleria,
  } = useGaleriaFotos({ tenantId: tenant?.id, alvoRef: fotoAlvoRef });

  // Libera o object URL da prévia ao trocar/fechar (evita vazamento).
  useEffect(() => {
    return () => { if (fotoPreview) URL.revokeObjectURL(fotoPreview); };
  }, [fotoPreview]);

  const escolherFoto = (e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // permite reescolher o mesmo arquivo depois
    if (!file) return;
    if (!file.type?.startsWith("image/")) return setErro("Escolha um arquivo de imagem.");
    setErro("");
    if (fotoPreview) URL.revokeObjectURL(fotoPreview);
    setFotoGaleriaOrigem(null); // enviar arquivo novo cancela escolha da galeria
    setFotoFile(file);
    setFotoPreview(URL.createObjectURL(file));
  };

  const removerFoto = () => {
    if (fotoPreview) URL.revokeObjectURL(fotoPreview);
    setFotoPreview("");
    setFotoFile(null);
    setFotoUrl("");
    setFotoGaleriaOrigem(null);
  };

  // Escolhe uma foto da galeria: mostra na prévia e marca para copiar no salvar.
  const selecionarDaGaleria = (foto) => {
    if (fotoPreview) URL.revokeObjectURL(fotoPreview);
    setFotoPreview("");
    setFotoFile(null);
    setFotoUrl(foto.url);
    setFotoGaleriaOrigem(foto.path);
    fecharGaleria();
    setErro("");
  };

  // Só endereço de imagem que o navegador não executa vai para o src.
  const srcFoto = srcDaFoto(fotoPreview || fotoUrl);
  const temFoto = !!srcFoto;

  const categorias = useMemo(
    () => [...new Set(products.map((p) => p.category).filter(Boolean))].sort(),
    [products]
  );

  // Produto novo é cadastrado aqui em `products` mesmo no modo integrado:
  // é o mesmo catálogo do PDV, e obrigar a pessoa a sair para o Cadastro
  // Produtos e voltar para importar era o caminho torto que existia.
  // Editar no integrado continua sem tocar em `products` — nome e preço
  // são do PDV.
  const criaProduto = !ehAddon || modo === "novo";

  const salvar = async () => {
    if (salvando) return;
    // Quem cria o produto precisa de nome+preço. O preço vai com duas casas, como
    // o banco grava (numeric(12,2), meio para longe do zero sobre o texto decimal):
    // é esse o preço tentado que a conferência do cadastro sem resposta compara, e
    // "0.004" seria gravado zerado (ajuste 3 da integração da rodada 298). O preço que
    // não cabe no banco (mais de R$ 9.999.999.999,99, ou grande demais para um número
    // exato, que iria nulo) é recusado aqui, com a frase do que fazer (ajuste 4 da
    // integração da rodada 298): o banco o recusaria com a frase genérica.
    const precoGravado = arredondarPreco(preco);
    if (criaProduto) {
      if (!nome.trim()) return setErro("Informe o nome do produto.");
      if (Number.isNaN(valorGuardado(preco))) return setErro("Confira o preço digitado: o aviso está junto do campo.");
      if (precoGrandeDemais(preco)) return setErro(fraseDoPrecoGrandeDemais());
      if (!(Number.isFinite(precoGravado) && precoGravado > 0)) return setErro("Preço deve ser maior que zero.");
    }
    setSalvando(true);
    setErro("");

    let produtoId = item?.produto_id;
    const novo = modo === "novo";
    let produtoGravado = false;
    // Nunca o texto do banco ou do navegador na tela: a frase diz o que já foi
    // gravado e o que resolve (fraseDoSalvarDoProduto).
    const falhou = (erroDaEtapa, etapa, { comoEdicao = false, ...doQueFoiGravado } = {}) => {
      setSalvando(false);
      relerAoFechar.current = true;
      setErro(fraseDoSalvarDoProduto(erroDaEtapa, {
        etapa, novo: novo && !comoEdicao, produtoGravado, integrado: ehAddon, ...doQueFoiGravado,
      }));
    };

    // Cria/atualiza o produto em products (este é o cadastro dele).
    if (criaProduto) {
      const payload = {
        name: nome.trim().toUpperCase(),
        price: precoGravado,
        category: categoria.trim() || "Delivery",
      };
      let listaAntes = products;
      if (novo && !produtoCriado.current && cadastroSemResposta.current) {
        // O cadastro anterior ficou sem resposta: a lista relida diz se ele foi
        // gravado. Sem ela, não dá para saber, e o cadastro não é chamado de novo.
        // Ajuste da revisão da rodada 336: o produto da chave que a lista relida não
        // traz (a loja com mais de 1000 produtos) é lido direto, pela chave.
        const { error: erroDaReleitura, produtos } = await reler([cadastroSemResposta.current]);
        if (erroDaReleitura) return falhou(erroDaReleitura, "conferir");
        const tentativa = cadastroSemResposta.current;
        cadastroSemResposta.current = null;
        listaAntes = produtos;
        const { achados } = conferirCadastrosSemResposta({
          idsAntes: tentativa.idsAntes,
          produtos,
          pendentes: [{ nome: tentativa.nome, categoria: tentativa.categoria, preco: tentativa.preco, chaveDoCadastro: tentativa.chaveDoCadastro }],
        });
        const achado = achados[0]?.produto;
        if (achado) {
          // É o produto gravado sem resposta: daqui em diante, edição dele. O que
          // está gravado é o que o banco tem; o Salvar regrava só se mudou.
          produtoCriado.current = {
            id: achado.id,
            payload: { name: achado.name, price: Number(achado.price), category: achado.category },
          };
          // O cadastro foi desta pessoa, e só agora se sabe: fica no registro como
          // o cadastro que respondeu (segundo ajuste da revisão da rodada 300).
          logAction(currentUser?.username, "delivery:produto:criar", {
            msg: `Produto de delivery criado: ${achado.name} (achado na lista relida, depois de um cadastro sem resposta)`,
            name: currentUser?.name,
            role: currentUser?.role,
          });
        }
      }
      if (novo && !produtoCriado.current) {
        const idsAntes = idsDosProdutos(listaAntes);
        const { data, error } = await addProduct({ ...payload, [CHAVE_DO_CADASTRO]: chaveDoCadastro });
        if (error || !data?.id) {
          // Sem resposta, o cadastro pode ter sido gravado: o Salvar seguinte
          // confere na lista relida antes de cadastrar de novo. A chave repetida
          // (rodada 336) diz que foi: a lista relida o acha pela chave.
          if (error && !fraseDaRecusa(error) && (isErroDeRede(error) || cadastroJaGravado(error))) {
            cadastroSemResposta.current = {
              idsAntes,
              nome: payload.name,
              categoria: payload.category,
              preco: payload.price,
              chaveDoCadastro: chaveDoCadastroVaiAoBanco() ? chaveDoCadastro : null,
            };
          }
          return falhou(error ?? {}, "produto");
        }
        produtoCriado.current = { id: data.id, payload };
        logAction(currentUser?.username, "delivery:produto:criar", { msg: `Produto de delivery criado: ${payload.name}`, name: currentUser?.name, role: currentUser?.role });
      } else if (novo) {
        // O produto novo já foi cadastrado num Salvar anterior que falhou depois
        // (ou foi achado na lista relida, depois de um cadastro sem resposta).
        const antes = produtoCriado.current.payload;
        const mudou = antes.name !== payload.name || antes.price !== payload.price || antes.category !== payload.category;
        if (mudou) {
          const { error } = await updateProduct(produtoCriado.current.id, payload);
          if (error) return falhou(error, "produto", { comoEdicao: true });
          produtoCriado.current = { ...produtoCriado.current, payload };
        }
      } else {
        const { error } = await updateProduct(item.produto_id, payload);
        if (error) return falhou(error, "produto");
      }
      if (novo) produtoId = produtoCriado.current.id;
      produtoGravado = true;
    }

    // Foto: se o dono escolheu uma nova, sobe agora (produto_id já existe).
    // Ajuste 3 da integração (ponto 7): a foto que falha não segura o resto. A
    // camada do delivery é gravada com a foto que já estava (nenhuma, no produto
    // novo), e a frase fala só da foto; o Salvar seguinte tenta a foto de novo.
    let fotoFinal = fotoUrl.trim() || null;
    let falhaDaFoto = null;
    let fotoEnviada = false;
    if (fotoFile) {
      const { url, error: eFoto } = await enviarFotoProduto({
        file: fotoFile,
        tenantId: tenant?.id,
        produtoId,
      });
      if (eFoto) falhaDaFoto = { erro: eFoto, etapa: "foto" };
      else { fotoFinal = url; fotoEnviada = true; }
    } else if (fotoGaleriaOrigem) {
      // Escolheu da galeria: copia para o slot próprio do produto (independência).
      const { url, error: eCopy } = await copiarFotoParaProduto({
        tenantId: tenant?.id,
        produtoId,
        origemPath: fotoGaleriaOrigem,
      });
      if (eCopy) falhaDaFoto = { erro: eCopy, etapa: "galeria" };
      else { fotoFinal = url; fotoEnviada = true; }
    }
    // A foto da galeria é de outro produto: sem a cópia, fica a que já estava.
    if (falhaDaFoto) fotoFinal = item?.foto_url || null;

    // Camada de delivery (sempre). Um upsert por produto: repetir não duplica.
    const { error } = await salvarProdutoDelivery({
      id: item?.id,
      produto_id: produtoId,
      foto_url: fotoFinal,
      descricao: descricao.trim() || null,
      disponivel,
      ordem: item?.ordem ?? 0,
    });
    // A foto nova já enviada trocou o arquivo do produto, no mesmo lugar que o
    // site usa: a frase não diz que nada foi gravado.
    if (error) return falhou(error, "delivery", { fotoEnviada, fotoFalhou: falhaDaFoto?.etapa ?? false });

    // Extras: só o que MUDOU. O produto e a camada de delivery já estão
    // gravados, então uma falha aqui não desfaz o cadastro — avisa e deixa
    // o resto salvo, em vez de fingir que nada aconteceu.
    // Cada vínculo gravado vira a base do Salvar seguinte; o que falhou continua
    // na diferença e é tentado de novo.
    const antes = extrasOriginais.current;
    const ligar = [...extras].filter((id) => !antes.has(id));
    const desligar = [...antes].filter((id) => !extras.has(id));
    const gravados = new Set(antes);
    let falhouExtra = false;
    for (const id of ligar) {
      const { error: e } = await vincularGrupoProduto(id, produtoId);
      if (e) falhouExtra = true;
      else gravados.add(id);
    }
    for (const id of desligar) {
      const { error: e } = await desvincularGrupoProduto(id, produtoId);
      if (e) falhouExtra = true;
      else gravados.delete(id);
    }
    extrasOriginais.current = gravados;

    setSalvando(false);
    if (falhaDaFoto) {
      // O resto está gravado; só a foto faltou. A janela fica, com a foto
      // escolhida, para o Salvar seguinte tentar de novo.
      relerAoFechar.current = true;
      const daFoto = fraseDoSalvarDoProduto(falhaDaFoto.erro, { etapa: falhaDaFoto.etapa, novo, produtoGravado, integrado: ehAddon });
      return setErro(falhouExtra ? `${daFoto} Os extras também não foram ajustados: tente de novo pela aba Complementos.` : daFoto);
    }
    if (falhouExtra) {
      relerAoFechar.current = true;
      return setErro("O produto foi salvo, mas não deu para ajustar os extras. Tente de novo pela aba Complementos.");
    }

    if (criaProduto) await recarregarProdutos();
    aviso(modo === "novo" ? "Produto adicionado ao delivery." : "Alterações salvas.", "ok");
    onSalvo();
  };

  return createPortal(
    <>
    <div className="delivery-view__overlay" {...fecharAoClicarFora(fechar)}>
      <div className="delivery-view__modal">
        <div className="delivery-view__modal-topo">
          <div className="delivery-view__modal-titulo">
            {modo === "novo" ? "Novo produto do delivery" : "Editar produto do delivery"}
          </div>
          <button aria-label="Fechar" onClick={fechar} className="delivery-view__modal-fechar">
            <LuX size={18} />
          </button>
        </div>

        {/* Produto novo: os campos do cadastro. Editando no integrado: só a
            referência do PDV, porque nome e preço são de lá. */}
        {!criaProduto ? (
          <div className="delivery-view__aviso delivery-view__aviso--info">
            <strong>{prod?.name || "Produto"}</strong>
            {prod?.price != null ? ` · ${formatarReais(prod.price)}` : ""}, nome e preço vêm do
            cadastro do PDV. Aqui você ajusta como ele aparece no delivery.
          </div>
        ) : (
          <>
            <div className="delivery-view__campo">
              <label className="delivery-view__label">Nome *</label>
              <input className="delivery-view__input" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Ex: X-Salada" maxLength={60} />
            </div>
            <div className="delivery-view__campo-linha">
              <div className="delivery-view__campo delivery-view__campo--flex">
                <label className="delivery-view__label">Preço (R$) *</label>
                <CampoDinheiro className="delivery-view__input" valor={preco} onValor={setPreco} placeholder="0,00" aria-label="Preço" />
              </div>
            </div>
            <div className="delivery-view__campo">
              <label className="delivery-view__label">Categoria</label>
              <input className="delivery-view__input" value={categoria} onChange={(e) => setCategoria(e.target.value)} placeholder="Ex: Lanches" maxLength={40} list="delivery-cats" />
              <datalist id="delivery-cats">{categorias.map((c) => <option key={c} value={c} />)}</datalist>
            </div>
          </>
        )}

        {/* Extras deste produto. Mesma biblioteca da aba Complementos — o
            grupo continua sendo reutilizável em vários produtos; aqui só se
            marca em quais ele aparece. Sem isto, criar um produto e dar
            extras a ele eram duas viagens de tela. */}
        {!carregandoExtras && !extrasIndisponiveis && (
          <div className="delivery-view__campo">
            <label className="delivery-view__label">
              Extras deste produto <span className="delivery-view__hint">(opcional)</span>
            </label>
            {/* Biblioteca vazia escondia a seção INTEIRA — quem cadastrava o
                primeiro produto do delivery não via nem que extras existiam,
                e tinha de descobrir sozinho a aba Complementos. */}
            {biblioteca.length === 0 && criandoGrupo == null && (
              <p className="delivery-view__hint">
                Nenhum grupo de extras ainda. Crie o primeiro aqui mesmo,
                depois ele fica disponível para os outros produtos também.
              </p>
            )}
            <div className="delivery-view__extras-lista">
              {biblioteca.map((g) => {
                const nItens = (g.itens ?? []).length;
                const obrigatorio = Number(g.min_escolhas) > 0;
                return (
                  <label key={g.id} className="delivery-view__import-item">
                    <input
                      type="checkbox"
                      checked={extras.has(String(g.id))}
                      onChange={() => alternarExtra(g.id)}
                    />
                    <span className="delivery-view__item-nome">{g.nome}</span>
                    <span className="delivery-view__hint">
                      {obrigatorio ? "Obrigatório" : "Opcional"} · {nItens}{" "}
                      {nItens === 1 ? "item" : "itens"}
                    </span>
                  </label>
                );
              })}
            </div>
            {criandoGrupo == null ? (
              <button
                type="button"
                onClick={() => setCriandoGrupo("")}
                className="delivery-view__extras-criar"
              >
                <LuPlus size={14} /> Criar grupo de extras
              </button>
            ) : (
              <NovoGrupoExtrasInline
                nomeInicial={criandoGrupo}
                onCancelar={() => setCriandoGrupo(null)}
                onCriado={(grupo, avisoParcial) => {
                  // Entra na lista JÁ marcado: quem acabou de criar o grupo
                  // para este produto não quer marcá-lo de novo.
                  setBiblioteca((prev) => [...prev, grupo]);
                  setExtras((prev) => new Set(prev).add(String(grupo.id)));
                  setCriandoGrupo(null);
                  if (avisoParcial) aviso?.(avisoParcial, "err");
                }}
              />
            )}
            <span className="delivery-view__hint">
              O mesmo grupo pode aparecer em vários produtos. Para editar as opções
              de um grupo que já existe, use a aba Complementos.
            </span>
          </div>
        )}

        {/* Camada de delivery (ambos os modos) — foto do produto (upload) */}
        <div className="delivery-view__campo">
          <label className="delivery-view__label">
            <LuImage size={13} className="delivery-view__label-icone" />
            Foto do produto
          </label>
          <div className="delivery-view__foto-upload">
            <input
              ref={fotoInputRef}
              type="file"
              accept={ACCEPT_IMAGEM}
              onChange={escolherFoto}
              className="delivery-view__foto-input"
            />
            {/* Clicar na foto abre o menu de escolha (enviar nova / galeria). */}
            <div className="delivery-view__foto-alvo-wrap">
              <button
                ref={fotoAlvoRef}
                type="button"
                className="delivery-view__foto-alvo"
                onClick={alternarMenuFoto}
                aria-haspopup="menu"
                aria-expanded={menuFotoAberto}
                title="Clique para trocar a foto"
              >
                {temFoto ? (
                  <img className="delivery-view__foto-preview" src={srcFoto} alt="Prévia da foto do produto" />
                ) : (
                  <div className="delivery-view__foto-vazia">
                    <LuImage size={26} />
                  </div>
                )}
                <span className="delivery-view__foto-editar">
                  <LuPencil size={12} color="#fff" />
                </span>
              </button>

              {menuFotoAberto && (
                <>
                  <div className="delivery-view__foto-menu-fundo" onClick={() => fecharMenuFoto()} />
                  <div className="delivery-view__foto-menu" role="menu" style={{ "--menu-topo": menuPos ? `${menuPos.top}px` : "auto", "--menu-esquerda": menuPos ? `${menuPos.left}px` : "auto" }}>
                    <button
                      type="button"
                      role="menuitem"
                      className="delivery-view__foto-menu-item"
                      onClick={() => { fecharMenuFoto(); fotoInputRef.current?.click(); }}
                    >
                      <LuUpload size={15} color={varColor(C.accent)} /> Enviar nova foto
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="delivery-view__foto-menu-item"
                      onClick={abrirGaleria}
                    >
                      <LuImages size={15} color={varColor(C.accent)} /> Escolher da galeria
                    </button>
                    {temFoto && (
                      <button
                        type="button"
                        role="menuitem"
                        className="delivery-view__foto-menu-item delivery-view__foto-menu-item--perigo"
                        onClick={() => { removerFoto(); fecharMenuFoto(); }}
                      >
                        <LuTrash2 size={15} /> Remover foto
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>

            <span className="delivery-view__hint">
              Clique na foto para enviar do celular ou escolher da galeria. Ajustamos o tamanho automaticamente.
            </span>
          </div>
        </div>
        <div className="delivery-view__campo">
          <label className="delivery-view__label">Descrição</label>
          <textarea className="delivery-view__textarea" value={descricao ?? ""} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex: Pão, hambúrguer, queijo, alface e tomate." maxLength={280} />
        </div>
        {erro && (
          <div className="delivery-view__aviso delivery-view__aviso--erro">
            <LuTriangleAlert size={14} className="gm-icone-texto" aria-hidden="true" /> {erro}
          </div>
        )}

        <div className="delivery-view__modal-botoes">
          <button onClick={fechar} className="delivery-view__btn delivery-view__btn--secundario">Cancelar</button>
          <button onClick={salvar} disabled={salvando} className="delivery-view__btn delivery-view__btn--primario">
            {salvando ? "Salvando…" : "Salvar"}
          </button>
        </div>
      </div>
    </div>

    {/* Galeria: todas as fotos já enviadas por este estabelecimento. */}
    {galeriaAberta && (
      <div className="delivery-view__overlay" {...fecharAoClicarFora(() => fecharGaleria())}>
        <div className="delivery-view__modal delivery-view__galeria">
          <div className="delivery-view__modal-topo">
            <div className="delivery-view__modal-titulo">
              <LuImages size={16} className="delivery-view__titulo-icone" />
              Galeria de fotos
            </div>
            <button aria-label="Fechar" onClick={() => fecharGaleria()} className="delivery-view__modal-fechar">
              <LuX size={18} />
            </button>
          </div>

          {galeriaCarregando ? (
            <div className="delivery-view__galeria-estado">
              <LuRefreshCw size={22} className="delivery-view__girando" />
              Carregando as fotos…
            </div>
          ) : galeriaErro ? (
            <div className="delivery-view__galeria-estado">
              <div className="delivery-view__aviso delivery-view__aviso--erro">
                <LuTriangleAlert size={14} className="gm-icone-texto" aria-hidden="true" /> {galeriaErro}
              </div>
              <button
                type="button"
                onClick={abrirGaleria}
                className="delivery-view__btn delivery-view__btn--sm delivery-view__btn--tentar"
              >
                <LuRefreshCw size={14} /> Tentar de novo
              </button>
            </div>
          ) : galeriaFotos.length === 0 ? (
            <div className="delivery-view__galeria-estado">
              <LuImage size={30} />
              <div className="delivery-view__galeria-estado-titulo">Nenhuma foto ainda</div>
              <div className="delivery-view__hint">
                Envie a primeira foto de um produto e ela aparecerá aqui para reusar.
              </div>
            </div>
          ) : (
            <div className="delivery-view__galeria-grade">
              {galeriaFotos.map((foto) => {
                const selecionada = fotoGaleriaOrigem === foto.path;
                return (
                  <button
                    key={foto.path}
                    type="button"
                    className={`delivery-view__galeria-item${selecionada ? " is-sel" : ""}`}
                    onClick={() => selecionarDaGaleria(foto)}
                    title="Usar esta foto"
                  >
                    <img src={foto.url} alt="Foto do delivery" loading="lazy" />
                    {selecionada && (
                      <span className="delivery-view__galeria-check">
                        <LuCheck size={14} color="#fff" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    )}
    </>,
    document.body
  );
}
