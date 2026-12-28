import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";

import { supabase } from "@/integrations/supabase/client";
import { effacerMemoires } from "@/lib/assistant-memoire";
import { effacerCacheHorsLigne } from "@/lib/cache-hors-ligne";

export function useDeconnexion() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useCallback(async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    effacerMemoires();
    effacerCacheHorsLigne();
    await supabase.auth.signOut();
    await navigate({ to: "/auth", replace: true });
  }, [queryClient, navigate]);
}
