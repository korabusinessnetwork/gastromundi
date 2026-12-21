// Termos de uso e política de privacidade do Kora PDV, publicados em
// kora.codes/termos e kora.codes/privacidade.
//
// Os textos moram aqui, separados da tela, para que a revisão jurídica mexa
// só neste arquivo. Escritos a partir do que o sistema guarda de verdade
// (levantamento de 21/12/2026, em docs/03_REGRAS_DE_NEGOCIO/TERMOS_E_PRIVACIDADE.md).
// Mudou o que o sistema coleta ou com quem ele fala? Atualize o texto e a
// VERSAO_DOS_DOCUMENTOS.
//
// Dados que só o dono da Kora sabe ficam em DADOS_DA_KORA. Enquanto algum
// estiver vazio, a página mostra o campo marcado para preencher e um aviso de
// que o texto está em revisão e ainda não vale.
//
// Marcação nos textos: {chave} vira o valor de DADOS_DA_KORA.
// Bloco de seção: string é parágrafo; { itens: [...] } é lista.

/** Dados da empresa que só o dono sabe. Preencha antes de publicar. */
export const DADOS_DA_KORA = {
  razaoSocial: "",
  cnpj: "",
  endereco: "",
  emailContato: "",
  encarregado: "",
  emailPrivacidade: "",
  foro: "",
};

/** Como cada campo aparece enquanto está vazio. */
export const ROTULOS_DOS_DADOS = {
  razaoSocial: "razão social da Kora",
  cnpj: "CNPJ da Kora",
  endereco: "endereço da sede da Kora",
  emailContato: "e-mail de atendimento",
  encarregado: "nome do encarregado de dados",
  emailPrivacidade: "e-mail do encarregado de dados",
  foro: "cidade e estado do foro",
};

/**
 * Versão dos dois documentos. A tabela de estabelecimentos já tem as colunas
 * termos_versao (padrão "1") e termos_aceitos_em; esta constante é a mesma
 * numeração. Suba a versão quando mudar algo que o cliente precisa aceitar.
 */
export const VERSAO_DOS_DOCUMENTOS = "1";

/** Dia da redação desta versão, no formato AAAA-MM-DD. */
export const ATUALIZADO_EM = "2026-12-21";

/** Prazo, em dias, que os dados ficam guardados depois do fim do contrato. */
export const DIAS_DE_GUARDA_APOS_O_FIM = 90;

/** Chaves de DADOS_DA_KORA ainda vazias. */
export function camposPendentes(dados = DADOS_DA_KORA) {
  return Object.keys(ROTULOS_DOS_DADOS).filter((chave) => !String(dados?.[chave] ?? "").trim());
}

/**
 * Quebra um texto com {chave} em pedaços para a tela: texto comum, valor
 * preenchido ou campo pendente. Chave desconhecida fica como está, para o erro
 * aparecer na revisão em vez de sumir.
 *
 * @returns {Array<{ texto: string, pendente?: boolean }>}
 */
export function pedacosDoTexto(texto, dados = DADOS_DA_KORA) {
  const pedacos = [];
  const marcacao = /\{([a-zA-Z]+)\}/g;
  let inicio = 0;
  let achado;
  while ((achado = marcacao.exec(texto)) !== null) {
    const chave = achado[1];
    if (!(chave in ROTULOS_DOS_DADOS)) continue;
    if (achado.index > inicio) pedacos.push({ texto: texto.slice(inicio, achado.index) });
    const valor = String(dados?.[chave] ?? "").trim();
    pedacos.push(valor ? { texto: valor } : { texto: `[preencher: ${ROTULOS_DOS_DADOS[chave]}]`, pendente: true });
    inicio = marcacao.lastIndex;
  }
  if (inicio < texto.length) pedacos.push({ texto: texto.slice(inicio) });
  return pedacos;
}

const GUARDA = DIAS_DE_GUARDA_APOS_O_FIM;

export const TERMOS_DE_USO = {
  caminho: "/termos",
  titulo: "Termos de uso",
  resumo: "As regras para contratar e usar o Kora PDV no seu estabelecimento.",
  secoes: [
    {
      titulo: "1. Quem somos e o que estes termos cobrem",
      blocos: [
        "O Kora PDV é um sistema de ponto de venda e gestão para restaurantes, bares, lanchonetes e negócios parecidos. Ele é oferecido por {razaoSocial}, CNPJ {cnpj}, com sede em {endereco}, chamada aqui de Kora.",
        "Estes termos valem para o site da Kora, para o sistema que roda no endereço do seu estabelecimento, para o aplicativo do garçom, para os programas de impressão e de pedidos sem internet instalados nos seus aparelhos e para o cardápio online do seu estabelecimento. Juntos, chamamos tudo isso de serviço.",
        "Você, aqui, é a pessoa ou a empresa que contrata o serviço para o próprio estabelecimento. As pessoas da sua equipe que entram no sistema são os usuários.",
      ],
    },
    {
      titulo: "2. Aceite",
      blocos: [
        "Ao criar a conta, contratar ou usar o serviço, você declara que leu e aceita estes termos e a política de privacidade. Se não concordar, não use o serviço.",
        "Quem aceita em nome de uma empresa declara ter poderes para isso. É preciso ter 18 anos ou mais e capacidade para assinar contratos.",
      ],
    },
    {
      titulo: "3. Sua conta e os usuários da sua equipe",
      blocos: [
        "Você cria os usuários da sua equipe, escolhe o cargo e as permissões de cada um e responde pelo que eles fazem no sistema.",
        { itens: [
          "Guarde as senhas em segredo e não compartilhe usuários entre pessoas. Cada pessoa com o próprio usuário deixa o registro de atividades confiável.",
          "Desative o usuário de quem sair da equipe.",
          "Avise a Kora assim que perceber uso indevido da sua conta.",
          "Mantenha seus dados de contato e de cobrança corretos.",
        ] },
      ],
    },
    {
      titulo: "4. O que o serviço inclui",
      blocos: [
        "O pacote inclui o ponto de venda, as comandas e mesas, o caixa, o estoque, o cardápio online com delivery, os relatórios e a emissão de nota fiscal do consumidor (NFC-e). O que está em cada pacote aparece no site na hora da contratação.",
        "Alguns recursos, como o Jarvas, o assistente com inteligência artificial, podem ter cobrança ou limites próprios, sempre informados antes de você ligá-los.",
        "O sistema muda com o tempo: ganha funções, melhora as que existem e, às vezes, troca uma função por outra. O que muda fica publicado nas Novidades do sistema, no site da Kora. Mudança que tire algo importante do seu pacote é avisada com antecedência.",
      ],
    },
    {
      titulo: "5. Funcionamento e disponibilidade",
      blocos: [
        "A Kora trabalha para o sistema ficar no ar o tempo todo, mas não garante funcionamento sem nenhuma interrupção. Pode haver paradas para manutenção, falhas dos fornecedores de hospedagem e problemas de internet.",
        "Quando a internet cai, o sistema guarda as vendas no próprio aparelho e as envia quando a conexão volta. Por isso, não limpe os dados do navegador de um aparelho com vendas guardadas sem antes enviá-las.",
        "Internet, computadores, celulares, impressoras e maquininhas do estabelecimento são de sua responsabilidade.",
      ],
    },
    {
      titulo: "6. Preço, pagamento e renovação",
      blocos: [
        "O preço, os períodos e os descontos são os mostrados no site no momento da contratação ou da renovação.",
        { itens: [
          "O pagamento é feito por um processador de pagamentos (hoje, o Asaas), por Pix, cartão de crédito, cartão de débito ou boleto. Os dados do cartão são digitados na página do processador; a Kora não recebe o número do cartão.",
          "O plano de 1 mês pago no cartão de crédito renova sozinho todo mês, até você desligar a renovação em Minha assinatura.",
          "Os planos de 3, 6 e 12 meses são uma cobrança só, paga à vista, e não renovam sozinhos.",
          "Os dias do período começam a contar quando o processador confirma o pagamento. No boleto, isso acontece quando o banco compensa.",
          "Mudança de preço vale a partir do período seguinte e é avisada com pelo menos 30 dias de antecedência.",
        ] },
      ],
    },
    {
      titulo: "7. Vencimento, carência e bloqueio",
      blocos: [
        "Depois do vencimento, há 3 dias de carência em que o sistema continua funcionando e avisa a gerência.",
        "Passada a carência, o acesso ao sistema fica bloqueado até o pagamento. A tela de pagamento continua aberta para você regularizar, e o acesso volta sozinho quando o pagamento é confirmado. O cardápio online continua no ar, mas não aceita pedidos enquanto durar o bloqueio.",
        "Seus dados não são apagados durante o bloqueio.",
      ],
    },
    {
      titulo: "8. Cancelamento e devolução",
      blocos: [
        "Só o dono do estabelecimento, o usuário com cargo de administrador, pode cancelar a assinatura, em Minha assinatura.",
        { itens: [
          "Até 7 dias úteis depois de um pagamento, o cancelamento devolve o valor daquele pagamento pelo mesmo meio e tira os dias que ele tinha dado.",
          "Depois desse prazo, o cancelamento desliga a renovação: nada mais é cobrado e o sistema funciona até o fim do período já pago, sem devolução proporcional.",
          "Se um pagamento for estornado ou contestado no banco ou no cartão, os dias que ele deu saem do seu período.",
        ] },
        "O que acontece com os seus dados depois do fim do contrato está no item 12.",
      ],
    },
    {
      titulo: "9. Nota fiscal eletrônica",
      blocos: [
        "O sistema emite a NFC-e em nome do seu estabelecimento, com o seu certificado digital, e a envia à Secretaria da Fazenda do seu estado.",
        { itens: [
          "Você responde pelos dados fiscais cadastrados, como regime tributário, inscrição estadual, CSC e a tributação de cada produto. A Kora recomenda conferir esse cadastro com o seu contador.",
          "A Kora entrega a ferramenta de emissão e não presta serviço de contabilidade nem de consultoria tributária.",
          "Quando a Secretaria da Fazenda estiver fora do ar, a emissão segue as regras de contingência do seu estado e pode atrasar.",
          "A lei exige guardar os arquivos das notas emitidas por 5 anos. Eles ficam no sistema enquanto o contrato durar; antes de encerrar, peça à Kora uma cópia deles.",
        ] },
      ],
    },
    {
      titulo: "10. Jarvas e inteligência artificial",
      blocos: [
        "O Jarvas responde perguntas sobre o seu negócio e lê o cardápio a partir de uma foto ou de um PDF. Para isso, ele envia números do negócio e o arquivo do cardápio a fornecedores de inteligência artificial, sem dados pessoais dos seus clientes.",
        "As respostas da inteligência artificial podem ter erros. Confira antes de decidir. O Jarvas nunca muda nada no sistema sem a confirmação de uma pessoa, e cada estabelecimento tem um limite de uso por dia.",
      ],
    },
    {
      titulo: "11. Uso permitido",
      blocos: [
        "Não é permitido:",
        { itens: [
          "usar o serviço para atividade ilegal ou para vender produto proibido;",
          "tentar ver ou mudar dados de outro estabelecimento, ou burlar as permissões e as travas do sistema;",
          "copiar, revender ou desmontar o sistema, ou tentar descobrir o código dele;",
          "sobrecarregar o serviço de propósito, inclusive com robôs ou pedidos automáticos;",
          "publicar no cardápio online conteúdo ilegal, ofensivo ou que viole direitos de outras pessoas;",
          "cadastrar dados pessoais sem ter uma base legal para isso.",
        ] },
        "Quem descumprir estas regras pode ter o acesso suspenso. Quando possível, a Kora avisa antes e dá prazo para corrigir.",
      ],
    },
    {
      titulo: "12. Seus dados e a proteção de dados pessoais",
      blocos: [
        "As vendas, os produtos, os clientes, os funcionários e tudo mais que você cadastra são seus. A Kora usa esses dados só para prestar o serviço.",
        "Pela Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018), o seu estabelecimento é o controlador dos dados pessoais dos seus clientes, funcionários e entregadores, e a Kora é a operadora: trata esses dados em seu nome e segundo as suas instruções, que são estes termos e o uso que você faz do sistema. Nesse papel, a Kora se compromete a:",
        { itens: [
          "tratar os dados só para prestar o serviço, nunca para outra finalidade, e nunca vendê-los;",
          "manter os dados em sigilo e protegidos com as medidas de segurança descritas na política de privacidade;",
          "usar apenas os fornecedores listados na política de privacidade e exigir deles o mesmo cuidado;",
          "ajudar você a atender os pedidos dos titulares, como acesso, correção e remoção de dados;",
          "avisar você sem demora se acontecer um incidente de segurança com os seus dados;",
          "devolver ou apagar os dados no fim do contrato, como descrito abaixo.",
        ] },
        "Você, como controlador, se compromete a ter base legal para os dados que cadastra, a informar seus clientes e funcionários sobre o uso desses dados e a cadastrar só o necessário.",
        `Quando o contrato termina, você pode pedir uma cópia dos seus dados pelo contato do item 17. A Kora guarda os dados por ${GUARDA} dias depois do fim, para o caso de você voltar, e depois os apaga ou os torna anônimos, salvo o que a lei obrigar a manter por mais tempo. Você pode pedir a exclusão antes desse prazo pelo contato do item 17.`,
      ],
    },
    {
      titulo: "13. Propriedade intelectual",
      blocos: [
        "O sistema, o código, a marca Kora e os materiais do site pertencem à Kora. Enquanto a assinatura estiver em dia, você tem uma licença para usar o serviço no seu estabelecimento, sem exclusividade e sem poder transferi-la.",
        "O logo, as fotos, as descrições do cardápio e o que mais você enviar continuam seus. Você autoriza a Kora a guardar e mostrar esse conteúdo só para prestar o serviço, por exemplo, no seu cardápio online.",
      ],
    },
    {
      titulo: "14. Responsabilidades",
      blocos: [
        "A Kora responde pelos danos que causar por falha do serviço, nos limites da lei. A Kora não responde por:",
        { itens: [
          "decisões tomadas a partir de relatórios, previsões ou respostas do Jarvas;",
          "falhas de internet, energia, aparelhos, impressoras ou maquininhas do estabelecimento;",
          "indisponibilidade da Secretaria da Fazenda, do processador de pagamentos ou de outros serviços de terceiros;",
          "multas ou impostos decorrentes de dados fiscais cadastrados de forma errada;",
          "uso do sistema por pessoas a quem você deu acesso.",
        ] },
        "Fora os casos em que a lei não permite limitar, a responsabilidade total da Kora fica limitada ao valor que você pagou pelo serviço nos 12 meses anteriores ao fato.",
      ],
    },
    {
      titulo: "15. Mudanças nestes termos",
      blocos: [
        "A Kora pode atualizar estes termos. Mudanças importantes são avisadas por e-mail ou no próprio sistema com pelo menos 30 dias de antecedência. Se não concordar, você pode cancelar antes de a mudança valer. Continuar usando depois disso significa aceitar a nova versão.",
      ],
    },
    {
      titulo: "16. Comunicações",
      blocos: [
        "A Kora fala com você pelo e-mail cadastrado na conta e por avisos dentro do sistema. Mantenha o e-mail atualizado.",
      ],
    },
    {
      titulo: "17. Contato, lei e foro",
      blocos: [
        "Dúvidas, pedidos e reclamações: {emailContato}.",
        "Estes termos seguem as leis do Brasil. Fica eleito o foro de {foro} para resolver qualquer disputa, sem prejuízo do direito do consumidor de propor ação no próprio domicílio, quando a lei garantir esse direito.",
      ],
    },
  ],
};

export const POLITICA_DE_PRIVACIDADE = {
  caminho: "/privacidade",
  titulo: "Política de privacidade",
  resumo: "Quais dados pessoais o Kora PDV guarda, para quê, com quem compartilha e como você exerce os seus direitos.",
  secoes: [
    {
      titulo: "1. Quem somos e a quem esta política se aplica",
      blocos: [
        "Esta política explica como {razaoSocial}, CNPJ {cnpj}, com sede em {endereco}, chamada aqui de Kora, trata dados pessoais no Kora PDV, seguindo a Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018).",
        "Ela vale para quem visita o site da Kora, para quem contrata o sistema, para as equipes dos estabelecimentos que usam o sistema e para os clientes desses estabelecimentos, inclusive quem pede pelo cardápio online.",
      ],
    },
    {
      titulo: "2. Os dois papéis da Kora",
      blocos: [
        { itens: [
          "Controladora: a Kora decide sobre os dados de quem visita o site, pede contato, contrata e paga o sistema, e sobre os registros que usa para a segurança do serviço.",
          "Operadora: os dados que cada estabelecimento cadastra, como os dos clientes, funcionários, entregadores e pedidos, pertencem ao estabelecimento, que é o controlador. A Kora só trata esses dados para prestar o serviço ao estabelecimento.",
        ] },
        "Se você é cliente de um restaurante que usa o Kora PDV, o responsável pelos seus dados é o restaurante, e é com ele que você deve falar primeiro. Se escrever para a Kora, ela encaminha o pedido ao restaurante e ajuda a respondê-lo.",
      ],
    },
    {
      titulo: "3. Quais dados tratamos",
      blocos: [
        "Quem pede contato pelo site: nome, WhatsApp, e-mail, nome do estabelecimento, endereço desejado para o sistema e o plano de interesse.",
        "Quem contrata: nome do responsável, e-mail, senha, nome do estabelecimento, endereço do sistema, CPF ou CNPJ de quem paga, plano escolhido e histórico de pagamentos. A senha é guardada pelo serviço de login de forma cifrada, e ninguém da Kora consegue lê-la. Os dados do cartão são digitados direto na página do processador de pagamentos.",
        "Dados fiscais do estabelecimento: CNPJ, inscrição estadual, razão social, endereço, o certificado digital com a senha dele, o CSC e as notas fiscais emitidas. O certificado, a senha e o CSC ficam num cofre cifrado. Parte do cadastro é preenchida a partir da consulta pública do CNPJ.",
        "Equipe do estabelecimento: nome, nome de usuário, cargo, permissões e senha, além do registro de atividades com data e hora (quem abriu uma comanda, lançou um item, deu um desconto ou cancelou uma venda) e das tentativas de entrada, usadas para barrar quem tenta adivinhar senhas.",
        "Clientes cadastrados no balcão: nome, telefone, CPF ou CNPJ, data de nascimento, endereço, observações e as compras feitas. O CPF aparece oculto na tela, só a gerência vê o número inteiro, e cada vez que isso acontece fica registrado.",
        "Clientes que pedem pelo cardápio online: nome, telefone, CEP, cidade, bairro, endereço, complemento, o ponto no mapa calculado a partir do endereço, a distância da entrega, os itens, o valor, a forma de pagamento e o troco. O sistema também guarda uma impressão cifrada do aparelho, que não identifica a pessoa, para barrar pedidos falsos e mostrar os pedidos feitos daquele aparelho.",
        "Consumidor na nota fiscal: CPF ou CNPJ e nome, quando a pessoa pede a nota com documento.",
        "Entregadores: nome, telefone, valor por entrega e os pagamentos feitos a eles.",
        "Uso do Jarvas e opiniões enviadas: a contagem de perguntas por dia, sem o texto das perguntas, o arquivo de cardápio enviado para leitura e as mensagens de opinião ou de problema enviadas pelo sistema.",
        "Dados técnicos: registros de erro do sistema, com dados pessoais mascarados antes de saírem, e registros de acesso exigidos pelo Marco Civil da Internet.",
      ],
    },
    {
      titulo: "4. Para que usamos e com qual base legal",
      blocos: [
        { itens: [
          "Prestar o serviço contratado, criar a conta, cobrar a assinatura e dar suporte: execução de contrato.",
          "Emitir nota fiscal e guardar documentos fiscais e registros de acesso: cumprimento de obrigação legal.",
          "Proteger o sistema, barrar fraudes e pedidos falsos, corrigir erros e melhorar o serviço: legítimo interesse, sempre com o mínimo de dados.",
          "Responder quem pede contato pelo site: procedimentos antes do contrato, a pedido da própria pessoa.",
          "Defender direitos em processos: exercício regular de direitos.",
        ] },
        "Para os dados que os estabelecimentos cadastram, quem define a finalidade e a base legal é o estabelecimento.",
        "A Kora não vende dados pessoais, não os usa para publicidade e não toma decisões automáticas que afetem os titulares.",
      ],
    },
    {
      titulo: "5. Com quem compartilhamos",
      blocos: [
        "A Kora usa fornecedores para fazer o serviço funcionar. Cada um recebe só o necessário para a sua parte:",
        { itens: [
          "Supabase: banco de dados, login e arquivos. O banco fica em São Paulo.",
          "Vercel: hospedagem do site e do sistema.",
          "Asaas: cobrança da assinatura (nome, e-mail, CPF ou CNPJ de quem paga e valor).",
          "Sentry: registro de erros do sistema, com dados pessoais mascarados.",
          "Anthropic e Google: inteligência artificial do Jarvas e da leitura de cardápio, só para quem usa esses recursos. Recebem números do negócio e o arquivo do cardápio, sem dados pessoais de clientes.",
          "Secretarias da Fazenda: as notas fiscais, por obrigação legal.",
          "BrasilAPI: consulta pública do CNPJ do estabelecimento.",
          "ViaCEP e OpenStreetMap: busca do endereço e mapa do cardápio online. O CEP e o endereço digitados vão para esses serviços para achar o ponto de entrega.",
          "Google Fonts: as letras do site são carregadas do Google, que recebe o endereço de internet de quem abre a página.",
        ] },
        "Os botões de WhatsApp do sistema só abrem o aplicativo no seu aparelho; nada é enviado sozinho.",
        "A Kora também pode compartilhar dados quando a lei, uma ordem judicial ou uma autoridade competente exigir.",
      ],
    },
    {
      titulo: "6. Transferência para fora do Brasil",
      blocos: [
        "Alguns fornecedores, como Vercel, Sentry, Anthropic e Google, tratam dados em servidores fora do Brasil, principalmente nos Estados Unidos. Essas transferências seguem o que a LGPD permite, com as garantias contratuais que esses fornecedores oferecem.",
      ],
    },
    {
      titulo: "7. Dados guardados no seu aparelho",
      blocos: [
        "O Kora PDV não usa cookies de publicidade nem de rastreamento. O navegador guarda alguns dados no próprio aparelho para o sistema funcionar:",
        { itens: [
          "a sessão de quem entrou, para não pedir a senha a cada tela;",
          "as vendas feitas sem internet, até elas serem enviadas;",
          "no cardápio online, os dados da última entrega (nome, telefone e endereço), para o cliente não digitar tudo de novo, e o código do aparelho usado para mostrar os pedidos dele.",
        ] },
        "Esses dados saem quando você limpa os dados do site no navegador. Num aparelho com vendas guardadas, envie as vendas antes de limpar.",
      ],
    },
    {
      titulo: "8. Por quanto tempo guardamos",
      blocos: [
        { itens: [
          "Dados da conta e do estabelecimento: enquanto o contrato durar.",
          `Depois do fim do contrato: por mais ${GUARDA} dias, para o caso de o cliente voltar. Depois disso, os dados são apagados ou tornados anônimos.`,
          "Documentos fiscais e de cobrança: pelo prazo que a lei tributária exige, em geral 5 anos.",
          "Registros de acesso: por 6 meses, como exige o Marco Civil da Internet.",
          "Registro de atividades do Jarvas: 90 dias, ou 1 ano quando registra quem viu o CPF de um cliente.",
          "Contatos pedidos pelo site que não viraram contrato: até 1 ano depois do último contato.",
        ] },
        "Quando o estabelecimento remove os dados de um cliente, o cadastro fica anônimo e o nome sai também dos registros de atividade.",
      ],
    },
    {
      titulo: "9. Como protegemos os dados",
      blocos: [
        { itens: [
          "Cada estabelecimento fica isolado no banco: um não vê os dados de outro.",
          "Cada pessoa da equipe só vê o que o cargo e as permissões dela permitem.",
          "Certificado digital, senhas e chaves ficam num cofre cifrado, nunca em texto aberto.",
          "Toda a comunicação com o sistema é cifrada.",
          "Os registros de erro saem com os dados pessoais mascarados.",
        ] },
        "Se acontecer um incidente de segurança que possa trazer risco ou dano relevante aos titulares, a Kora avisa a Autoridade Nacional de Proteção de Dados (ANPD), os estabelecimentos afetados e, quando for o caso, os titulares, como manda a LGPD.",
      ],
    },
    {
      titulo: "10. Seus direitos",
      blocos: [
        "Pela LGPD, você pode pedir:",
        { itens: [
          "a confirmação de que tratamos dados seus e o acesso a eles;",
          "a correção de dados incompletos, errados ou desatualizados;",
          "a anonimização, o bloqueio ou a eliminação de dados desnecessários ou tratados em desacordo com a lei;",
          "a portabilidade dos dados para outro fornecedor;",
          "a informação sobre com quem compartilhamos os seus dados;",
          "a revogação do consentimento, quando ele for a base do tratamento;",
          "a revisão de decisões tomadas só por meio automático.",
        ] },
        "Para exercer esses direitos, escreva para {emailPrivacidade}. A Kora pode pedir uma confirmação de identidade antes de atender e responde no prazo da lei. Se o pedido for sobre os dados que um restaurante cadastrou, a Kora encaminha ao restaurante e ajuda a responder.",
        "Você também pode reclamar na Autoridade Nacional de Proteção de Dados (ANPD).",
      ],
    },
    {
      titulo: "11. Crianças e adolescentes",
      blocos: [
        "A contratação do Kora PDV é só para maiores de 18 anos. Os estabelecimentos não devem cadastrar dados de crianças sem o consentimento de um dos pais ou do responsável legal.",
      ],
    },
    {
      titulo: "12. Encarregado de dados",
      blocos: [
        "O encarregado pelo tratamento de dados pessoais da Kora é {encarregado}, no e-mail {emailPrivacidade}.",
      ],
    },
    {
      titulo: "13. Mudanças nesta política",
      blocos: [
        "Esta política pode mudar quando o sistema ou a lei mudarem. A versão em vigor fica sempre nesta página, com a data da última atualização. Mudanças importantes são avisadas por e-mail ou no próprio sistema.",
      ],
    },
  ],
};

export const DOCUMENTOS_LEGAIS = [TERMOS_DE_USO, POLITICA_DE_PRIVACIDADE];
