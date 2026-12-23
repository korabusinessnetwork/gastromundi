import { useCallback, useEffect, useRef, useState } from "react";
import { situacaoDoProvedor, cadastrarNoEmissor } from "@/features/fiscal/dados/provedorFiscal";

/**
 * Estado do quadro "Emissor de notas" da Configuração fiscal (rodada 241):
 * por onde o estabelecimento emite, a situação do cadastro no emissor e o
 * cadastro em si, com carregando, erro e retorno de sucesso.
 *
 * `situacao` é o que a camada de dados devolveu (`disponivel`, `provedor`,
 * `situacao`, `mensagem`, `atualizadoEm`, `ambiente`) ou `null` enquanto
 * carrega ou depois de uma falha. `retorno` é a resposta do último clique em
 * cadastrar: `{ tipo: "sucesso"|"recusado"|"erro", texto, falta? }`. No
 * erro, `texto` é a frase da camada de dados (o 503 do emissor não ligado e o
 * 401 da sessão vencida têm frase própria, sem mandar tentar de novo).
 */
export function useEmissorDeNotas() {
  const [situacao, setSituacao] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(null);
  const [cadastrando, setCadastrando] = useState(false);
  const [retorno, setRetorno] = useState(null);
  // Trava síncrona de clique repetido: o estado só muda no próximo desenho,
  // e dois cliques no mesmo quadro disparariam dois cadastros.
  const ocupado = useRef(false);
  const montado = useRef(true);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    const { data, error } = await situacaoDoProvedor();
    if (!montado.current) return;
    setSituacao(error ? null : data);
    setErro(error ?? null);
    setCarregando(false);
  }, []);

  // Releitura sem passar por "carregando": o quadro continua na tela com o
  // retorno do clique. Se a leitura falhar, fica o que já estava.
  const releer = useCallback(async () => {
    const { data, error } = await situacaoDoProvedor();
    if (!montado.current || error) return;
    setSituacao(data);
  }, []);

  useEffect(() => {
    montado.current = true;
    carregar();
    return () => { montado.current = false; };
  }, [carregar]);

  const cadastrar = useCallback(async () => {
    if (ocupado.current) return;
    ocupado.current = true;
    setCadastrando(true);
    setRetorno(null);
    const { data, error } = await cadastrarNoEmissor();
    ocupado.current = false;
    if (!montado.current) return;
    setCadastrando(false);
    if (error) {
      setRetorno({ tipo: "erro", texto: error.message, falta: error.falta ?? [] });
      // A recusa do emissor fica gravada no banco (rodada 240): sem reler, o
      // selo seguiria "Cadastrado" depois de um "Atualizar cadastro" recusado.
      await releer();
      return;
    }
    setSituacao((s) => ({
      ...(s ?? { disponivel: true, provedor: "brasilnfe", ambiente: null }),
      situacao: data.situacao,
      mensagem: data.mensagem,
      atualizadoEm: new Date().toISOString(),
    }));
    setRetorno(
      data.situacao === "cadastrada"
        ? { tipo: "sucesso", texto: "Empresa cadastrada no emissor de notas." }
        : { tipo: "recusado", texto: data.mensagem ? `O emissor recusou o cadastro: ${data.mensagem}` : "O emissor recusou o cadastro. Confira os dados e tente de novo." },
    );
  }, [releer]);

  return { situacao, carregando, erro, cadastrando, retorno, cadastrar, recarregar: carregar };
}
