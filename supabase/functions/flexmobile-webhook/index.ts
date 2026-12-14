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
  return supplied.toLowerCase() === calculated;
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

  let event: { id?: string; event_id?: string; type?: string };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }
  const eventId = event.id ?? event.event_id;
  if (!eventId) return new Response("Missing event id", { status: 400 });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRole) return new Response("Server not configured", { status: 503 });

  const supabase = createClient(supabaseUrl, serviceRole);
  const payloadHash = await sha256(rawBody);
  const { error: receiptError } = await supabase
    .from("ks3_flexmobile_webhook_receipts")
    .insert({
      provider: "flexmobile",
      provider_event_id: eventId,
      payload_hash: payloadHash,
      result: "received",
    });
  if (receiptError) {
    if (receiptError.code === "23505") return new Response("Event already received", { status: 200 });
    return new Response("Receipt could not be saved", { status: 500 });
  }

  return new Response(JSON.stringify({ received: true }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
});
