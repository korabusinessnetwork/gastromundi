import { describe, it, expect } from "vitest";
import {
  TIPOS_CHAVE_PIX, normalizarChavePix, formatarChavePix, conferirCadastroPix, recusaDaChavePix, fraseDaTrocaDaChave,
  avisoDeQuemTrocou, CHAVE_PIX_SEM_CONFIRMACAO, CHAVE_PIX_AINDA_NAO, CHAVE_PIX_NAO_SALVA,
} from "./chavePix";

// A mesma tabela está no cenário de banco 130 (bloco 3): a tela e o banco
// aceitam e recusam as mesmas chaves, e guardam o mesmo texto.
const ACEITAS = [
  ["cpf", "529.982.247-25", "52998224725"],
  ["cpf", " 52998224725 ", "52998224725"],
  ["cnpj", "11.222.333/0001-81", "11222333000181"],
  ["telefone", "(11) 91234-5678", "+5511912345678"],
  ["telefone", "+55 11 91234-5678", "+5511912345678"],
  ["telefone", "5511912345678", "+5511912345678"],
  // DDD 55 (Rio Grande do Sul): o começo 55 não é o código do Brasil.
  ["telefone", "55 99123-4567", "+5555991234567"],
  ["email", "Financeiro@Cantina.com.br", "financeiro@cantina.com.br"],
  ["aleatoria", "123E4567-E12B-12D1-A456-426655440000", "123e4567-e12b-12d1-a456-426655440000"],
];

const RECUSADAS = [
  ["cpf", "529.982.247-24"],
  ["cpf", "111.111.111-11"],
  ["cpf", "5299822472"],
  ["cpf", "cpf 52998224725"],
  ["cnpj", "11.222.333/0001-82"],
  ["cnpj", "00.000.000/0000-00"],
  ["telefone", "1234-5678"],
  ["telefone", "(11) 1234-5678"],
  ["telefone", "+1 11 91234-5678"],
  ["telefone", "(01) 91234-5678"],
  ["email", "financeiro"],
  ["email", "a@b"],
  ["email", "a b@cantina.com"],
  ["email", "<a>@cantina.com"],
  ["email", `${"a".repeat(70)}@exemplo.com`],
  ["aleatoria", "123e4567e12b12d1a456426655440000"],
  ["aleatoria", "123e4567-e12b-12d1-a456-42665544000z"],
  ["inventado", "52998224725"],
];

describe("normalizarChavePix", () => {
  it.each(ACEITAS)("%s aceita %s", (tipo, bruto, chave) => {
    expect(normalizarChavePix(tipo, bruto)).toEqual({ chave, erro: null });
  });

  it.each(RECUSADAS)("%s recusa %s, com o motivo em português", (tipo, bruto) => {
    const { chave, erro } = normalizarChavePix(tipo, bruto);
    expect(chave).toBeNull();
    expect(erro).toMatch(/\.$/);
  });

  it("CNPJ com letras tem frase própria, com a saída", () => {
    expect(normalizarChavePix("cnpj", "12.ABC.345/01DE-35").erro).toMatch(/letras.*chave aleatória/i);
  });

  it("o normalizado passa de novo e dá o mesmo", () => {
    for (const [tipo, , chave] of ACEITAS) expect(normalizarChavePix(tipo, chave).chave).toBe(chave);
  });
});

describe("tipos de chave", () => {
  it("a aleatória e o CNPJ vêm primeiro e são as recomendadas", () => {
    expect(TIPOS_CHAVE_PIX.map((t) => t.id)).toEqual(["aleatoria", "cnpj", "cpf", "telefone", "email"]);
    expect(TIPOS_CHAVE_PIX.filter((t) => t.recomendada).map((t) => t.id)).toEqual(["aleatoria", "cnpj"]);
  });

  it("mostra a chave como a pessoa reconhece", () => {
    expect(formatarChavePix("cpf", "52998224725")).toBe("529.982.247-25");
    expect(formatarChavePix("cnpj", "11222333000181")).toBe("11.222.333/0001-81");
    expect(formatarChavePix("telefone", "+5511912345678")).toBe("(11) 91234-5678");
    expect(formatarChavePix("email", "a@b.com")).toBe("a@b.com");
    expect(formatarChavePix("telefone", null)).toBe("");
  });
});

describe("conferirCadastroPix", () => {
  const BOM = { tipo: "cnpj", chave: "11.222.333/0001-81", nome: "Cantina da Praça", cidade: "São Paulo" };

  it("cadastro certo devolve os dados como vão para o banco", () => {
    expect(conferirCadastroPix(BOM)).toEqual({
      dados: { tipo: "cnpj", chave: "11222333000181", nome: "Cantina da Praca", cidade: "Sao Paulo" },
      erros: {},
    });
  });

  it("diz o que falta, campo a campo, e não devolve dados", () => {
    const { dados, erros } = conferirCadastroPix({ tipo: "cnpj", chave: "11", nome: " ", cidade: "" });
    expect(dados).toBeNull();
    expect(Object.keys(erros)).toEqual(["chave", "nome", "cidade"]);
  });
});

describe("recusaDaChavePix", () => {
  it("sem erro, sem recusa", () => expect(recusaDaChavePix(null)).toBeNull());

  it("as frases da migration passam inteiras", () => {
    expect(recusaDaChavePix({ code: "42501", message: "Só o administrador pode cadastrar ou trocar a chave Pix." }))
      .toBe("Só o administrador pode cadastrar ou trocar a chave Pix.");
    expect(recusaDaChavePix({ code: "22023", message: "Esta chave Pix não está certa, confira e tente de novo." }))
      .toBe("Esta chave Pix não está certa, confira e tente de novo.");
  });

  it("sem resposta, ou com um erro que não é do banco, não afirma se a mudança entrou", () => {
    // O banco pode ter gravado antes de a resposta se perder.
    expect(CHAVE_PIX_SEM_CONFIRMACAO).toMatch(/confirmar se a mudança entrou/);
    expect(recusaDaChavePix({ message: "A conexão com o servidor demorou demais (tempo limite)." })).toBe(CHAVE_PIX_SEM_CONFIRMACAO);
    expect(recusaDaChavePix({ message: "<html>504 Gateway</html>" })).toBe(CHAVE_PIX_SEM_CONFIRMACAO);
    // Com código, quem respondeu foi o banco, e ele desfez tudo.
    expect(recusaDaChavePix({ code: "23514", message: "violates check constraint" })).toBe(CHAVE_PIX_NAO_SALVA);
  });

  it("sem internet, banco sem a migration e texto técnico viram frase de gente", () => {
    expect(recusaDaChavePix({ message: "TypeError: Failed to fetch" })).toBe(CHAVE_PIX_SEM_CONFIRMACAO);
    expect(recusaDaChavePix({ code: "PGRST202", message: "Could not find the function" })).toBe(CHAVE_PIX_AINDA_NAO);
    expect(recusaDaChavePix({ code: "42501", message: "permission denied for table chave_pix" })).toBe(CHAVE_PIX_NAO_SALVA);
    expect(recusaDaChavePix({ code: "XX000", message: "internal" })).toBe(CHAVE_PIX_NAO_SALVA);
  });
});

describe("fraseDaTrocaDaChave", () => {
  const base = { quem_nome: "Ana", tipo: "cnpj", chave: "11222333000181", nome: "Cantina A", tipo_antes: null, chave_antes: null };

  it("diz quem fez o quê, com a chave que ficou ou a que saiu", () => {
    expect(fraseDaTrocaDaChave({ ...base, acao: "cadastrou" })).toBe("Ana cadastrou a chave 11.222.333/0001-81");
    expect(fraseDaTrocaDaChave({ ...base, acao: "trocou", tipo_antes: "cpf", chave_antes: "52998224725" }))
      .toBe("Ana trocou a chave 529.982.247-25 por 11.222.333/0001-81");
    expect(fraseDaTrocaDaChave({ quem_nome: "Ana", acao: "removeu", tipo: null, chave: null, tipo_antes: "telefone", chave_antes: "+5511912345678" }))
      .toBe("Ana removeu a chave (11) 91234-5678");
  });

  it("mostra o usuário de acesso junto do nome", () => {
    expect(fraseDaTrocaDaChave({ ...base, quem: "beto", acao: "cadastrou" })).toBe("Ana (beto) cadastrou a chave 11.222.333/0001-81");
    // Sem nome no cadastro o banco grava o próprio usuário: não repete.
    expect(fraseDaTrocaDaChave({ ...base, quem: "beto", quem_nome: "beto", acao: "cadastrou" })).toBe("beto cadastrou a chave 11.222.333/0001-81");
  });

  // Ajuste da revisão: o administrador mudava o próprio nome e o próprio usuário
  // para os de outra pessoa, trocava a chave, e o registro ficava no nome dela.
  it("quem trocou é a conta: vale o nome e o usuário de hoje dela, e não o texto da hora", () => {
    const troca = { ...base, quem: "beto", quem_nome: "Beto Lima", acao: "cadastrou", conta: { nome: "Ana Souza", usuario: "ana" } };
    expect(fraseDaTrocaDaChave(troca)).toBe("Ana Souza (ana) cadastrou a chave 11.222.333/0001-81");
    expect(avisoDeQuemTrocou(troca)).toBe("Na hora da mudança, o cadastro desta conta dizia Beto Lima (beto).");
  });

  it("com o cadastro igual ao da hora, não avisa nada", () => {
    expect(avisoDeQuemTrocou({ ...base, quem: "ana", quem_nome: "Ana Souza", conta: { nome: "Ana Souza", usuario: "ana" } })).toBeNull();
    expect(avisoDeQuemTrocou({ ...base, quem: "ana", quem_nome: "ana", conta: { nome: "ana", usuario: "ana" } })).toBeNull();
  });

  it("mudou só o nome, ou só o usuário: avisa também", () => {
    expect(avisoDeQuemTrocou({ ...base, quem: "ana", quem_nome: "Ana", conta: { nome: "Ana Souza", usuario: "ana" } })).toMatch(/dizia Ana \(ana\)\.$/);
    expect(avisoDeQuemTrocou({ ...base, quem: "ana", quem_nome: "Ana", conta: { nome: "Ana", usuario: "ana2" } })).toMatch(/dizia Ana \(ana\)\.$/);
  });

  it("a conta que não existe mais: fica o texto da hora, e a tela diz que ela foi excluída", () => {
    const troca = { ...base, quem: "beto", quem_nome: "Beto Lima", acao: "cadastrou", conta: null };
    expect(fraseDaTrocaDaChave(troca)).toBe("Beto Lima (beto) cadastrou a chave 11.222.333/0001-81");
    expect(avisoDeQuemTrocou(troca)).toBe("Esta conta foi excluída. O nome é o que estava no cadastro na hora da mudança.");
  });

  it("mudar só o nome ou a cidade não é dito como troca de chave", () => {
    expect(fraseDaTrocaDaChave({ ...base, acao: "trocou", tipo_antes: "cnpj", chave_antes: "11222333000181" }))
      .toBe("Ana mudou o nome ou a cidade de quem recebe, com a mesma chave");
  });
});
