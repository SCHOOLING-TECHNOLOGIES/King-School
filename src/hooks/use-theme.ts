import { useCallback, useEffect, useState } from "react";

export const CLE_THEME = "scolink-theme";

/** Thème clair/sombre mémorisé sur l'appareil. La classe est posée avant l'affichage par __root. */
export function useTheme() {
  const [sombre, setSombre] = useState(false);

  useEffect(() => {
    setSombre(document.documentElement.classList.contains("dark"));
  }, []);

  const basculer = useCallback(() => {
    const suivant = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", suivant);
    try {
      localStorage.setItem(CLE_THEME, suivant ? "dark" : "light");
    } catch {
      // stockage indisponible : le thème vaut pour cette visite seulement
    }
    setSombre(suivant);
  }, []);

  return { sombre, basculer };
}
