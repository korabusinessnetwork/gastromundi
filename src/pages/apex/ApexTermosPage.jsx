import ApexDocumentoLegal from "./ApexDocumentoLegal";
import { TERMOS_DE_USO } from "@/features/apex/regras/documentosLegais";

/** `/termos`, os termos de uso do Kora PDV. */
export default function ApexTermosPage() {
  return <ApexDocumentoLegal documento={TERMOS_DE_USO} />;
}
