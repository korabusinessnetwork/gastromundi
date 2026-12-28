/**
 * Manuais da área "Nota fiscal" (rodada 228).
 *
 * Cada nome entre aspas curvas é o texto da tela, conferido no código pelo
 * teste conteudoParte2.test.js. Telas lidas: PainelFiscal, CertificadoDigital,
 * TutorialFiscal, InutilizarNumeracao, HistoricoNfce, BotaoReimprimirNfce,
 * CancelarNfce, ReenviarPendentesNfce, ImpostosAdmin e ModalFiscal, as seções
 * da Gestão (AdminView) e o aviso do certificado no Painel (PrecisaAtencao).
 *
 * Módulo nulo de propósito: a nota fiscal é um adicional do plano (nfe), e
 * as telas fiscais abrem pela permissão, sem módulo de plano na rota.
 */

const CONFIGURACAO_FISCAL = { rotulo: "Configuração Fiscal", rota: "/app/fiscal" };
const NOTAS_EMITIDAS = { rotulo: "Notas Emitidas", rota: "/app/notas-fiscais" };

export const MANUAIS = [
  {
    id: "fiscal-configurar-a-nota-fiscal",
    area: "fiscal",
    titulo: "Configurar a emissão de nota fiscal",
    resumo: "Para emitir a nota do consumidor, o estabelecimento envia o certificado digital, informa a Inscrição Estadual e o CSC, testa e liga a emissão.",
    modulo: null,
    tela: CONFIGURACAO_FISCAL,
    secoes: [
      {
        titulo: "Abrir a configuração",
        passos: [
          "Abra o menu “Gestão” e toque em “Configuração Fiscal”.",
          "O quadro do alto, “Situação da nota fiscal”, mostra cada passo e diz o que já está feito e o que falta. Com tudo preenchido, ele passa a dizer “Tudo pronto para emitir”.",
        ],
        dica: "A nota fiscal é um adicional do plano. A tela abre para quem tem a permissão Configurações, e só o Administrador envia o certificado.",
      },
      {
        titulo: "Enviar o certificado digital",
        passos: [
          "No quadro “Certificado digital”, toque em “Escolher arquivo” e escolha o arquivo do certificado A1, que termina em .pfx ou .p12.",
          "Digite a “Senha do certificado”, a que veio junto com ele.",
          "Toque em “Enviar certificado”. O sistema confere o arquivo e preenche sozinho o CNPJ, a razão social e o endereço.",
        ],
        dica: "Se o certificado só está instalado no computador, toque em “Só tem o certificado instalado no computador?”, logo abaixo do botão, e siga os passos para exportar o arquivo.",
      },
      {
        titulo: "Informar a Inscrição Estadual e o CSC",
        passos: [
          "Em “Inscrição Estadual (IE)”, digite só os números. Quem emite nota precisa da IE; se a empresa não tem, fale com o contador.",
          "Em “Número do CSC”, digite o número curto do CSC, que a Sefaz mostra junto com a senha.",
          "No quadro do certificado, cole a “Senha do CSC” e toque em “Salvar”.",
          "Toque em “Salvar” no quadro da situação.",
        ],
        dica: "O CSC é gerado no site da Sefaz do seu estado. Enquanto falta, a própria tela mostra o passo a passo de onde achar a IE e o CSC.",
      },
      {
        titulo: "Testar e ligar a emissão",
        passos: [
          "Em “Ambiente de emissão”, deixe “Homologação (teste)”, que emite notas sem valor fiscal.",
          "Marque “Emissão fiscal ativa”, toque em “Salvar configuração” e faça uma venda de teste. Confira a nota em “Notas Emitidas”.",
          "Com o teste dando certo, escolha “Produção”. A janela “Mudar para Produção?” pede confirmação: toque em “Sim, usar Produção” e depois em “Salvar configuração”.",
          "A partir daí, as vendas saem com a nota fiscal de verdade.",
        ],
        dica: "Produção emite notas reais, com valor fiscal, para os seus clientes. Só mude quando estiver pronto para emitir de verdade.",
      },
      {
        titulo: "Conferir os dados da empresa",
        passos: [
          "Toque em “Conferir os dados preenchidos” para ver a identidade da empresa, o “Regime tributário” e o endereço.",
          "Os endereços da Sefaz são preenchidos sozinhos. Só mexa em “Avançado: endereços da Sefaz” se o suporte pedir.",
        ],
      },
    ],
  },
  {
    id: "fiscal-o-que-fica-com-o-contador",
    area: "fiscal",
    titulo: "O que fica com você e o que fica com o contador",
    resumo: "O sistema emite a nota, mas os dados fiscais da empresa e dos produtos são decisão do contador. Veja o que pedir a ele e o que é seu.",
    modulo: null,
    tela: CONFIGURACAO_FISCAL,
    secoes: [
      {
        titulo: "Peça ao contador",
        passos: [
          "O número da Inscrição Estadual, ou a confirmação de que a empresa é isenta.",
          "O regime tributário da empresa.",
          "Os dados fiscais de cada produto: NCM, CFOP, os códigos de tributação e as alíquotas. Eles vão em “Impostos”, no menu “Gestão”. Impostos aparece para quem tem a permissão Configurações, de fábrica só o Administrador.",
          "Ajuda para gerar o CSC no site da Sefaz, se você não tiver o acesso.",
          "A decisão de inutilizar uma faixa de numeração que pulou.",
        ],
        dica: "Na dúvida sobre imposto, pergunte ao contador antes de preencher. Dado fiscal errado faz a Sefaz rejeitar a nota.",
      },
      {
        titulo: "Fica com você, no sistema",
        passos: [
          "Enviar o certificado digital e renová-lo antes de vencer. O Painel avisa a partir de 30 dias antes.",
          "Testar e ligar a emissão.",
          "Conferir as notas emitidas, reimprimir o cupom e cancelar dentro do prazo.",
        ],
      },
    ],
  },
  {
    id: "fiscal-impostos-dos-produtos",
    area: "fiscal",
    titulo: "Preencher os impostos de cada produto",
    resumo: "Cada produto vendido com nota precisa do NCM, do CFOP e da situação do ICMS. A tela Impostos mostra quantos já estão prontos e o que falta em cada um.",
    modulo: null,
    tela: { rotulo: "Impostos", rota: "/app/admin", secao: "impostos" },
    secoes: [
      {
        titulo: "Encontrar os que faltam",
        passos: [
          "Abra o menu “Gestão” e toque em “Impostos”.",
          "Em “Impostos dos produtos”, escolha “Faltando imposto” no filtro de situação. O selo “Incompleto” diz na própria linha o que falta.",
          "Use a busca ou o filtro de categoria para achar um produto.",
        ],
        dica: "“Impostos” aparece na “Gestão” para quem tem a permissão Configurações, de fábrica só o Administrador. O Gerente vê a Gestão sem Impostos: peça ao Administrador para preencher os impostos ou para liberar a permissão.",
      },
      {
        titulo: "Preencher",
        passos: [
          "Na linha do produto, toque em “Configurar”. Se ele já tiver dados, o botão é “Editar”.",
          "Preencha o NCM, o CFOP e a situação do ICMS, que o contador passa. Alíquotas, PIS e COFINS ficam em “Mais opções”.",
          "Toque em “Salvar imposto”.",
        ],
        dica: "Os campos seguem o regime tributário: empresa do Simples Nacional usa CSOSN, e a de Lucro Presumido ou Lucro Real usa CST.",
      },
    ],
  },
  {
    id: "fiscal-trocar-o-certificado",
    area: "fiscal",
    titulo: "Trocar o certificado digital antes de vencer",
    resumo: "O certificado A1 tem validade. Vencido, a emissão de nota para. Troque assim que renovar com a certificadora.",
    modulo: null,
    tela: CONFIGURACAO_FISCAL,
    secoes: [
      {
        titulo: "Saber quando trocar",
        passos: [
          "O quadro “Certificado digital” mostra até quando ele vale, com o selo “Válido”, a contagem de dias quando está perto de vencer, ou “Vencido”.",
          "O “Painel” também avisa no quadro “Precisa da sua atenção”, a partir de 30 dias antes.",
        ],
      },
      {
        titulo: "Trocar",
        passos: [
          "Renove o certificado com a certificadora.",
          "Em “Configuração Fiscal”, toque em “Trocar certificado”.",
          "Escolha o arquivo novo, digite a senha dele e toque em “Enviar certificado”.",
        ],
        dica: "Só o Administrador troca ou remove o certificado. Remover para a emissão até outro ser enviado.",
      },
    ],
  },
  {
    id: "fiscal-notas-emitidas",
    area: "fiscal",
    titulo: "Consultar e reimprimir as notas emitidas",
    resumo: "A tela Notas Emitidas lista cada nota do consumidor, com a situação, reimprime o cupom e reenvia as notas que ficaram esperando a Sefaz.",
    modulo: null,
    tela: NOTAS_EMITIDAS,
    secoes: [
      {
        titulo: "Abrir e filtrar",
        passos: [
          "Abra o menu “Gestão” e toque em “Notas Emitidas”.",
          "Filtre pela situação: “Todas”, “Autorizadas”, “Pendentes”, “Rejeitadas” ou “Canceladas”.",
          "Para achar uma nota, cole a chave de acesso na busca, ou escolha as datas em “De” e “Até”.",
          "No fim da lista, toque em “Carregar mais” para ver as mais antigas.",
        ],
        dica: "A tela abre para quem tem a permissão de Relatórios. O menu “Gestão” aparece para quem tem a permissão Configurações, Financeiro ou Relatórios. O Gerente de fábrica vê nele “Financeiro”, “Notas Emitidas” e “Manuais”. Nota emitida em teste aparece marcada como homologação.",
      },
      {
        titulo: "Reimprimir o cupom",
        passos: [
          "Na linha da nota, toque em “Reimprimir cupom”.",
        ],
      },
      {
        titulo: "Notas esperando a Sefaz",
        passos: [
          "Quando a Sefaz está fora do ar, as vendas continuam e as notas ficam esperando. A tela mostra quantas são.",
          "O sistema tenta de novo sozinho a cada 10 minutos. Para tentar na hora, toque em “Reenviar agora”.",
        ],
      },
    ],
  },
  {
    id: "fiscal-cancelar-uma-nota",
    area: "fiscal",
    titulo: "Cancelar uma nota fiscal",
    resumo: "Uma nota autorizada pode ser cancelada dentro do prazo da Sefaz, com uma justificativa. O cancelamento é definitivo.",
    modulo: null,
    tela: NOTAS_EMITIDAS,
    secoes: [
      {
        titulo: "Cancelar",
        passos: [
          "Em “Notas Emitidas”, ache a nota e toque em “Cancelar NFC-e”.",
          "Escreva o motivo com pelo menos 15 letras, por exemplo “Cliente desistiu da compra.”",
          "Toque em “Confirmar cancelamento”. Quando a Sefaz aceita, aparece “NFC-e cancelada.”",
        ],
        dica: "Cancelar nota é do Gerente e do Administrador. A tela “Notas Emitidas” fica no menu “Gestão”. O menu “Gestão” aparece para quem tem a permissão Configurações, Financeiro ou Relatórios. O Gerente de fábrica vê nele “Financeiro”, “Notas Emitidas” e “Manuais”. Fora do prazo, a tela avisa “Fora do prazo de cancelamento da NFC-e.” e não mostra o botão. Nesse caso, fale com o contador.",
      },
      {
        titulo: "O que não se cancela por aqui",
        passos: [
          "Nota pendente, ainda na fila da Sefaz: espere a autorização.",
          "Nota rejeitada: não há nota válida para cancelar.",
          "Cancelar a nota não cancela a venda. A venda paga se cancela na Frente de Caixa, em “Comandas fechadas”.",
        ],
      },
    ],
  },
  {
    id: "fiscal-inutilizar-numeracao",
    area: "fiscal",
    titulo: "Inutilizar uma faixa de numeração",
    resumo: "Quando uma faixa de números de nota pulou e nunca virou nota, ela precisa ser inutilizada na Sefaz. É definitivo.",
    modulo: null,
    tela: CONFIGURACAO_FISCAL,
    secoes: [
      {
        titulo: "Inutilizar",
        passos: [
          "Abra a “Configuração Fiscal” e desça até “Inutilizar faixa de numeração”.",
          "Confira a “Série” e preencha o “Número inicial” e o “Número final” da faixa que pulou.",
          "Escreva a “Justificativa” e toque em “Inutilizar faixa”.",
          "A tela pede confirmação. Toque em “Confirmar inutilização”.",
        ],
        dica: "Só o Administrador inutiliza numeração. Use só para números que nunca viraram nota e, na dúvida, fale com o contador antes: esses números não poderão mais ser usados.",
      },
    ],
  },
];
