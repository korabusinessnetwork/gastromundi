import ApexDocumentoLegal from "./ApexDocumentoLegal";
import { POLITICA_DE_PRIVACIDADE } from "@/features/apex/regras/documentosLegais";

/** `/privacidade`, a política de privacidade do Kora PDV. */
export default function ApexPrivacidadePage() {
  return <ApexDocumentoLegal documento={POLITICA_DE_PRIVACIDADE} />;
}
