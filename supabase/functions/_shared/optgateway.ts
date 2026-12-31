export function parseOptAmountMinor(value: unknown): number | null {
  if (typeof value !== "string" || !/^(0|[1-9]\d*)(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const minor = Number(whole) * 100 + Number((fraction + "00").slice(0, 2));
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

function hexToBytes(value: string): Uint8Array | null {
  if (!/^[a-f0-9]{64}$/i.test(value)) return null;
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) out[i] = Number.parseInt(value.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function equalBytesConstantTime(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left[i] ^ right[i];
  return difference === 0;
}

export async function verifyOptGatewaySignature(
  rawBody: string,
  header: string | null,
  secret: string,
  nowMs = Date.now(),
): Promise<boolean> {
  if (!header || !secret.startsWith("whsec_") || secret.length < 12) return false;

  const parts = new Map<string, string>();
  for (const item of header.split(",")) {
    const separator = item.indexOf("=");
    if (separator <= 0) return false;
    const key = item.slice(0, separator).trim();
    const value = item.slice(separator + 1).trim();
    if ((key !== "t" && key !== "v1") || !value || parts.has(key)) return false;
    parts.set(key, value);
  }

  const timestampText = parts.get("t");
  const signatureText = parts.get("v1");
  if (!timestampText || !/^\d{9,12}$/.test(timestampText) || !signatureText) return false;
  const timestamp = Number(timestampText);
  if (!Number.isSafeInteger(timestamp) || Math.abs(nowMs / 1000 - timestamp) > 300) return false;

  const expectedBytes = hexToBytes(signatureText);
  if (!expectedBytes) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const calculated = new Uint8Array(await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${timestampText}.${rawBody}`),
  ));
  return equalBytesConstantTime(calculated, expectedBytes);
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
