import { createFileRoute, redirect } from "@tanstack/react-router";

import { premierOnglet } from "@/lib/roles";

// /app ouvre le premier onglet du rôle connecté.
export const Route = createFileRoute("/_authenticated/app/")({
  beforeLoad: ({ context }) => {
    const { role } = context.compte;
    if (role) throw redirect({ to: "/app/$onglet", params: { onglet: premierOnglet(role) }, replace: true });
  },
  component: () => null,
});
