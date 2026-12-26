import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

function hex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256(value: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

async function validSignature(rawBody: string, signature: string | null, secret: string): Promise<boolean> {
  if (!signature) return false;
  const supplied = signature.startsWith("sha256=") ? signature.slice(7) : signature;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const calculated = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody)));
  const recue = supplied.toLowerCase();
  // Durée de comparaison constante : ne révèle pas à quel caractère la signature diffère.
  let ecart = recue.length ^ calculated.length;
  for (let i = 0; i < calculated.length; i++) ecart |= calculated.charCodeAt(i) ^ (recue.charCodeAt(i) || 0);
  return ecart === 0;
}

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  const secret = Deno.env.get("FLEXMOBILE_WEBHOOK_SECRET");
  if (!secret) return new Response("Webhook not configured", { status: 503 });

  const rawBody = await request.text();
  if (!(await validSignature(rawBody, request.headers.get("x-flexmobile-signature"), secret))) {
    return new Response("Invalid signature", { status: 401 });
  }

  // Format provisoire, à ajuster à la documentation du fournisseur dès sa réception.
  // `reference` est la clé d'idempotence de la transaction créée par l'application.
  let event: { id?: string; event_id?: string; reference?: string; status?: string; amount_minor?: number; currency?: string };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }
  const eventId = event.id ?? event.event_id;
  if (!eventId) return new Response("Missing event id", { status: 400 });
  const { reference, status, amount_minor: montant, currency } = event;
  if (!reference || !status || !Number.isSafeInteger(montant) || !currency) {
    return new Response("Missing payment fields", { status: 400 });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRole) return new Response("Server not configured", { status: 503 });

  const supabase = createClient(supabaseUrl, serviceRole);
  const payloadHash = await sha256(rawBody);
  // Reçu, transaction, abonnement et journal sont mis à jour dans une seule transaction, une seule fois.
  const { data, error } = await supabase.rpc("ks3_traiter_evenement_paiement", {
    _evenement_id: eventId,
    _empreinte: payloadHash,
    _reference: reference,
    _statut: status,
    _montant: montant,
    _devise: currency,
  });
  // Une erreur passagère laisse le fournisseur renvoyer la notification.
  if (error) return new Response("Event could not be processed", { status: 500 });

  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
});
