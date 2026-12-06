// Fases de infraestrutura e sinais de assinatura, para o Dashboard do Console.
// Fonte: docs/01_ARQUITETURA/capacidade-e-custos.md (plano de 2026-12-05).
// Quando o plano mudar, mude aqui junto: a tela lê só deste arquivo.

/** Fases do plano, da menor para a maior. `ate` é o último número de clientes pagantes da fase. */
export const FASES_DE_INFRAESTRUTURA = [
  {
    numero: 0,
    nome: "Piloto, sem cobrança",
    ate: 0,
    custo: "US$ 0 por mês",
    assinar: ["Nada além do que já existe."],
  },
  {
    numero: 1,
    nome: "Primeiros clientes pagantes",
    ate: 50,
    custo: "cerca de US$ 45 a 50 por mês",
    assinar: [
      "Vercel Pro, o plano grátis proíbe uso comercial",
      "Supabase Pro",
      "E-mail próprio para o login, grátis no Resend ou no Brevo",
      "Monitor de queda, grátis no UptimeRobot ou no Better Stack",
    ],
  },
  {
    numero: 2,
    nome: "Crescimento",
    ate: 200,
    custo: "cerca de US$ 300 a 450 por mês",
    assinar: [
      "Servidor do banco Medium no Supabase",
      "Recuperação por ponto no tempo, 7 dias",
      "Desligar o teto de gastos do Supabase, com alerta de gasto",
      "Sentry Team e Resend Pro, quando os grátis esgotarem",
    ],
  },
  {
    numero: 3,
    nome: "Escala",
    ate: 500,
    custo: "cerca de US$ 550 a 750 por mês",
    assinar: [
      "Servidor do banco Large no Supabase, XL se o processador seguir alto",
      "Projeto Supabase de teste separado",
      "Segunda vaga na Vercel, quando entrar mais uma pessoa no desenvolvimento",
    ],
  },
];

/** Clientes que contam para a fase: quem paga, em dia ou em atraso. */
export function contarPagantes(kpis) {
  return (Number(kpis?.ativos) || 0) + (Number(kpis?.emCarencia) || 0);
}

/**
 * A fase em que a plataforma está e o que falta para a próxima.
 * Acima de 500 clientes o plano acabou: `alemDoPlano` avisa para refazê-lo.
 */
export function faseDaPlataforma(pagantes) {
  const n = Math.max(0, Number(pagantes) || 0);
  const indice = FASES_DE_INFRAESTRUTURA.findIndex((f) => n <= f.ate);
  const ultima = FASES_DE_INFRAESTRUTURA.length - 1;
  const fase = FASES_DE_INFRAESTRUTURA[indice < 0 ? ultima : indice];
  const proxima = indice < 0 ? null : FASES_DE_INFRAESTRUTURA[indice + 1] ?? null;
  return {
    fase,
    proxima,
    faltam: proxima ? fase.ate + 1 - n : null,
    alemDoPlano: indice < 0,
  };
}

/** O código do projeto no Supabase, tirado da URL (`https://<código>.supabase.co`). */
export function codigoDoProjeto(urlSupabase) {
  const m = /^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/i.exec(String(urlSupabase ?? "").trim());
  return m ? m[1] : null;
}

/** Página de relatórios do projeto no painel do Supabase. */
export function linkDoPainelSupabase(urlSupabase) {
  const codigo = codigoDoProjeto(urlSupabase);
  return codigo ? `https://supabase.com/dashboard/project/${codigo}/reports` : "https://supabase.com/dashboard";
}

/**
 * Os sinais do plano, na ordem da tabela do documento. `situacao`:
 * "agora" (o Console sabe que chegou a hora), "depois" (o Console sabe que
 * ainda não chegou) ou "painel" (o navegador não mede, conferir no painel).
 */
export function sinaisDeInfraestrutura(pagantes, urlSupabase) {
  const n = Math.max(0, Number(pagantes) || 0);
  const supabase = { rotulo: "Abrir o Supabase", href: linkDoPainelSupabase(urlSupabase) };
  const porContagem = (minimo) => (n >= minimo ? "agora" : "depois");
  return [
    {
      chave: "primeiro-cliente",
      sinal: "Vai cobrar o primeiro cliente",
      acao: "Vercel Pro, Supabase Pro, e-mail próprio para o login e monitor de queda",
      situacao: porContagem(1),
      quando: "Ao chegar em 1 cliente pagante",
    },
    {
      chave: "50-clientes",
      sinal: "Mais de 50 clientes pagantes",
      acao: "Recuperação por ponto no tempo e servidor Small ou Medium",
      situacao: porContagem(51),
      quando: "Ao chegar em 51 clientes pagantes",
    },
    {
      chave: "conexoes",
      sinal: "Pico de conexões ao vivo acima de 350",
      acao: "Desligar o teto de gastos e criar alerta de gasto, senão o tempo real trava em 500",
      situacao: "painel",
      onde: "Supabase, Relatórios, Realtime",
      link: supabase,
    },
    {
      chave: "processador",
      sinal: "Processador do banco acima de 70% no almoço ou no jantar, por uma semana",
      acao: "Subir um tamanho de servidor, fora do horário de pico",
      situacao: "painel",
      onde: "Supabase, Relatórios, Banco de dados",
      link: supabase,
    },
    {
      chave: "memoria",
      sinal: "Memória do banco acima de 80%, ou consultas lentas",
      acao: "Subir um tamanho de servidor",
      situacao: "painel",
      onde: "Supabase, Relatórios, Banco de dados",
      link: supabase,
    },
    {
      chave: "disco",
      sinal: "Disco do banco acima de 80%",
      acao: "Nada a assinar, o disco cresce sozinho; conferir o arquivamento do registro de atividade",
      situacao: "painel",
      onde: "Supabase, Relatórios, Banco de dados",
      link: supabase,
    },
    {
      chave: "emails",
      sinal: "Mais de 100 e-mails por dia",
      acao: "Resend Pro",
      situacao: "painel",
      onde: "Painel do serviço de e-mail",
    },
    {
      chave: "erros",
      sinal: "Monitor de erros esgotando antes do fim do mês",
      acao: "Sentry Team",
      situacao: "painel",
      onde: "Sentry, Estatísticas de uso",
      link: { rotulo: "Abrir o Sentry", href: "https://sentry.io/" },
    },
    {
      chave: "200-clientes",
      sinal: "200 clientes pagantes",
      acao: "Projeto de teste separado e teste de carga",
      situacao: porContagem(200),
      quando: "Ao chegar em 200 clientes pagantes",
    },
    {
      chave: "certificacao",
      sinal: "Cliente exigindo certificação ou suporte com prazo em contrato",
      acao: "Avaliar o Supabase Team",
      situacao: "painel",
      onde: "Na conversa com o cliente",
    },
  ];
}
