import crypto from "node:crypto";
const secret = () => process.env.SESSION_SECRET || "itsewu-fp-sbd-local-secret-key";
export function createDemoAccess(now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ scope: "demo-data", exp: now + 86400000, nonce: crypto.randomBytes(16).toString("hex") })).toString("base64url");
  return `${payload}.${crypto.createHmac("sha256", secret()).update(payload).digest("hex")}`;
}
export function verifyDemoAccess(token: string | undefined, now = Date.now()) {
  if (!token) return false;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || !/^[a-f0-9]{64}$/.test(signature) || extra) return false;
  const expected = crypto.createHmac("sha256", secret()).update(payload).digest("hex");
  if (signature.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return false;
  try { const data = JSON.parse(Buffer.from(payload, "base64url").toString()); return data.scope === "demo-data" && typeof data.exp === "number" && data.exp > now; }
  catch { return false; }
}
