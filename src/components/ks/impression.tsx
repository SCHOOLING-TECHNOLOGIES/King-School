import { Printer } from "lucide-react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

import { Button } from "@/components/ui/button";

const STYLE = `#impression { display: none; }
@media print {
  body > *:not(#impression) { display: none !important; }
  html, body { height: auto !important; overflow: visible !important; background: white !important; }
  #impression { display: block !important; padding: 12mm; }
  #impression, #impression * { color: black !important; background: white !important; box-shadow: none !important; }
}`;

/** Affiche un document et son bouton. La copie imprimée est placée hors de l'écran, pour ne contenir que le document. */
export function Imprimable({ libelle, children }: { libelle: string; children: ReactNode }) {
  return (
    <>
      {children}
      <Button type="button" variant="outline" onClick={() => window.print()}>
        <Printer /> {libelle}
      </Button>
      {createPortal(<div id="impression" aria-hidden="true"><style>{STYLE}</style>{children}</div>, document.body)}
    </>
  );
}
