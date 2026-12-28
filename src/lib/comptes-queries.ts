import { queryOptions } from "@tanstack/react-query";

import { listerComptes, listerComptesMinistere, listerEcoles, obtenirContexte } from "./comptes.functions";

export const contexteQueryOptions = (userId: string) =>
  queryOptions({
    queryKey: ["contexte", userId],
    queryFn: () => obtenirContexte(),
    staleTime: 60_000,
  });

export const comptesQueryOptions = queryOptions({
  queryKey: ["comptes"],
  queryFn: () => listerComptes(),
});

export const comptesMinistereQueryOptions = queryOptions({
  queryKey: ["comptes-ministere"],
  queryFn: () => listerComptesMinistere(),
});

export const ecolesQueryOptions = queryOptions({
  queryKey: ["ecoles"],
  queryFn: () => listerEcoles(),
});
