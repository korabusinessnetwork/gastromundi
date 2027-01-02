import { describe, it, expect } from "vitest";
import { mudancaDoProprioCargo, OUTRO_ADMIN_SEM_CONTA, UNICO_ADMINISTRADOR } from "./proprioCargo";

const ana = { id: 1, name: "Ana", role: "admin", active: true, auth_id: "conta-ana" };
const beto = { id: 2, name: "Beto", role: "admin", active: true, auth_id: "conta-beto" };
const carla = { id: 3, name: "Carla", role: "caixa", active: true, auth_id: "conta-carla" };
const mudanca = (usuarios, p = {}) => mudancaDoProprioCargo({ editadoId: 1, usuarioId: 1, usuarios, ...p });
const LIVRE = { trava: null, pedeConfirmacao: false };

describe("mudancaDoProprioCargo", () => {
  it("o único administrador não muda o próprio cargo: ninguém devolveria", () => {
    expect(mudanca([ana, carla])).toEqual({ trava: UNICO_ADMINISTRADOR, pedeConfirmacao: false });
    expect(mudanca([ana])).toEqual({ trava: UNICO_ADMINISTRADOR, pedeConfirmacao: false });
  });

  it("outro administrador desligado não conta", () => {
    expect(mudanca([ana, { ...beto, active: false }]).trava).toBe(UNICO_ADMINISTRADOR);
  });

  it("outro administrador sem conta para entrar também não devolve o cargo, e a frase diz o que fazer", () => {
    expect(mudanca([ana, { ...beto, auth_id: null }])).toEqual({ trava: OUTRO_ADMIN_SEM_CONTA, pedeConfirmacao: false });
    expect(mudanca([ana, { ...beto, auth_id: null }, { ...beto, id: 4 }])).toEqual({ trava: null, pedeConfirmacao: true });
  });

  it("com outro administrador, pode mudar, com confirmação", () => {
    expect(mudanca([ana, beto])).toEqual({ trava: null, pedeConfirmacao: true });
  });

  it("editar outra pessoa, cadastrar alguém ou não ser administrador: nada muda", () => {
    expect(mudanca([ana, beto], { editadoId: 2 })).toEqual(LIVRE);
    expect(mudanca([ana, carla], { editadoId: 3 })).toEqual(LIVRE);
    expect(mudanca([ana], { editadoId: null })).toEqual(LIVRE);
    expect(mudanca([ana, carla], { editadoId: 3, usuarioId: 3 })).toEqual(LIVRE);
    expect(mudanca([ana], { editadoId: undefined, usuarioId: undefined })).toEqual(LIVRE);
  });
});
