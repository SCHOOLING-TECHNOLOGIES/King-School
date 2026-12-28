/** Endpoint FlexMobile historique retiré par le Cahier des charges V2. */
Deno.serve(() => new Response(
  JSON.stringify({ ok: false, error: "FLEXMOBILE_RETIRED", message: "Les abonnements SaaS ont été supprimés. Aucun paiement n'est traité par cet endpoint." }),
  { status: 410, headers: { "content-type": "application/json; charset=utf-8" } },
));
