import { parseOptAmountMinor, verifyOptGatewaySignature } from "./optgateway.ts";

async function makeSignature(secret: string, timestamp: number, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const bytes = new Uint8Array(await crypto.subtle.sign(
    "HMAC", key, new TextEncoder().encode(`${timestamp}.${body}`),
  ));
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `t=${timestamp},v1=${hex}`;
}

Deno.test("OPT Gateway amount parser uses exact USD minor units", () => {
  if (parseOptAmountMinor("30") !== 3000) throw new Error("30 must become 3000 minor units");
  if (parseOptAmountMinor("30.0") !== 3000) throw new Error("30.0 must become 3000 minor units");
  if (parseOptAmountMinor("30.05") !== 3005) throw new Error("30.05 must become 3005 minor units");
  if (parseOptAmountMinor("0.01") !== 1) throw new Error("0.01 must become one minor unit");
  for (const invalid of ["", "30.005", "-1.00", "1,25", "NaN", 30, null]) {
    if (parseOptAmountMinor(invalid) !== null) throw new Error(`Invalid amount accepted: ${String(invalid)}`);
  }
});

Deno.test("OPT Gateway webhook signature accepts only valid raw body and fresh timestamp", async () => {
  const secret = "whsec_unit_test_secret_123456";
  const body = '{"id":"evt_test_1","type":"checkout.session.completed","data":{"reference":"KS-ABC"}}';
  const now = 1_798_712_400_000;
  const timestamp = Math.floor(now / 1000);
  const signature = await makeSignature(secret, timestamp, body);

  if (!await verifyOptGatewaySignature(body, signature, secret, now)) {
    throw new Error("Valid OPT Gateway signature was rejected");
  }
  if (await verifyOptGatewaySignature(body + " ", signature, secret, now)) {
    throw new Error("A changed raw body was accepted");
  }
  if (await verifyOptGatewaySignature(body, signature, secret, now + 301_000)) {
    throw new Error("A stale signature was accepted");
  }
  if (await verifyOptGatewaySignature(body, null, secret, now)) {
    throw new Error("A missing signature was accepted");
  }
  if (await verifyOptGatewaySignature(body, signature, "wrong_secret", now)) {
    throw new Error("A wrong webhook secret was accepted");
  }
});

Deno.test("OPT Gateway signature parser rejects duplicate and malformed fields", async () => {
  const secret = "whsec_unit_test_secret_123456";
  const body = "{}";
  const timestamp = 1_798_712_400;
  const signature = await makeSignature(secret, timestamp, body);
  if (await verifyOptGatewaySignature(body, `${signature},v1=${"0".repeat(64)}`, secret, timestamp * 1000)) {
    throw new Error("Duplicate signature version accepted");
  }
  if (await verifyOptGatewaySignature(body, "t=x,v1=00", secret, timestamp * 1000)) {
    throw new Error("Malformed signature accepted");
  }
});
