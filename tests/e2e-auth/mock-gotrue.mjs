// Máy chủ giả lập Supabase Auth (GoTrue) – CHỈ để kiểm thử luồng đăng nhập bằng mã.
import http from "node:http";
import { createHash, randomUUID } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import postgres from "postgres";

const PORT = Number(process.env.MOCK_GOTRUE_PORT ?? 54400);
const SECRET = new TextEncoder().encode("mock-gotrue-jwt-secret-0123456789abcdef");
const sql = postgres(process.env.DATABASE_URL ?? "postgres://postgres@127.0.0.1:54329/mos", { max: 2, onnotice: () => {} });

const users = new Map(); // email -> {id, password}
const pending = new Map(); // email -> {code, challenge, method}
const authCodes = new Map(); // auth_code -> {email, challenge}
const outbox = []; // email đã "gửi"

const b64url = (buf) => Buffer.from(buf).toString("base64url");

async function userFor(email) {
  let u = users.get(email);
  if (!u) {
    u = { id: randomUUID(), email };
    users.set(email, u);
    await sql`insert into auth.users (id, email) values (${u.id}, ${email}) on conflict (email) do nothing`;
    const [row] = await sql`select id from auth.users where email = ${email}`;
    u.id = row.id;
  }
  return u;
}

async function session(email) {
  const u = await userFor(email);
  const now = Math.floor(Date.now() / 1000);
  const access_token = await new SignJWT({
    email, role: "authenticated", aud: "authenticated", user_metadata: {}, app_metadata: { provider: "email" },
    session_id: randomUUID(), is_anonymous: false,
  }).setProtectedHeader({ alg: "HS256", typ: "JWT" }).setSubject(u.id).setIssuedAt(now).setExpirationTime(now + 3600).sign(SECRET);
  const user = { id: u.id, aud: "authenticated", role: "authenticated", email, user_metadata: {}, app_metadata: { provider: "email" }, created_at: new Date().toISOString() };
  return { access_token, token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: randomUUID(), user };
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
};

async function userFromToken(req) {
  const token = (req.headers.authorization ?? "").replace(/^Bearer /, "");
  const { payload } = await jwtVerify(token, SECRET);
  return payload;
}

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json", ...CORS });
  res.end(body === undefined ? "" : JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  let raw = "";
  for await (const c of req) raw += c;
  const body = raw ? JSON.parse(raw) : {};
  try {
    if (req.method === "OPTIONS") {
      res.writeHead(204, CORS);
      return res.end();
    }
    if (url.pathname === "/auth/v1/signup" && req.method === "POST") {
      if (users.get(body.email)?.password) return send(res, 422, { code: 422, error_code: "user_already_exists", msg: "User already registered" });
      if ((body.password ?? "").length < 6) return send(res, 422, { code: 422, error_code: "weak_password", msg: "weak" });
      const u = await userFor(body.email);
      u.password = body.password;
      return send(res, 200, await session(body.email));
    }
    if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "password") {
      const u = users.get(body.email);
      if (!u || u.password !== body.password) return send(res, 400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
      return send(res, 200, await session(body.email));
    }
    if (url.pathname === "/auth/v1/user" && req.method === "PUT") {
      const p = await userFromToken(req);
      const u = users.get(p.email);
      if (body.password) u.password = body.password;
      return send(res, 200, { id: u.id, email: p.email, aud: "authenticated", role: "authenticated", user_metadata: {}, app_metadata: {} });
    }
    const adminUser = /^\/auth\/v1\/admin\/users\/([0-9a-f-]{36})$/.exec(url.pathname);
    if (adminUser) {
      const entry = [...users.values()].find((x) => x.id === adminUser[1]);
      if (req.method === "GET") {
        if (!entry) return send(res, 404, { code: 404, error_code: "user_not_found", msg: "not found" });
        return send(res, 200, { id: entry.id, email: entry.email, aud: "authenticated", user_metadata: {}, app_metadata: {} });
      }
      if (req.method === "PUT") {
        if (!entry) return send(res, 404, { code: 404, error_code: "user_not_found", msg: "not found" });
        if (body.password) entry.password = body.password;
        return send(res, 200, { id: entry.id, email: entry.email, aud: "authenticated", user_metadata: {}, app_metadata: {} });
      }
      if (req.method === "DELETE") {
        if (entry) users.delete(entry.email);
        await sql`delete from auth.users where id = ${adminUser[1]}`;
        return send(res, 200, {});
      }
    }
    if (url.pathname === "/auth/v1/otp" && req.method === "POST") {
      if (body.email.startsWith("ratelimit")) return send(res, 429, { code: 429, error_code: "over_email_send_rate_limit", msg: "email rate limit exceeded" });
      const code = String(100000 + Math.floor(Math.random() * 899999));
      pending.set(body.email, { code, challenge: body.code_challenge, method: body.code_challenge_method });
      outbox.push({ email: body.email, code, redirect_to: url.searchParams.get("redirect_to") });
      return send(res, 200, {});
    }
    if (url.pathname === "/auth/v1/verify" && req.method === "POST") {
      const p = pending.get(body.email);
      if (!p || p.code !== body.token) return send(res, 403, { code: 403, error_code: "otp_expired", msg: "Token has expired or is invalid" });
      pending.delete(body.email);
      return send(res, 200, await session(body.email));
    }
    if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "pkce") {
      const a = authCodes.get(body.auth_code);
      const ok = a && b64url(createHash("sha256").update(body.code_verifier).digest()) === a.challenge;
      if (!ok) return send(res, 400, { code: 400, error_code: "bad_code_verifier", msg: "invalid" });
      authCodes.delete(body.auth_code);
      return send(res, 200, await session(a.email));
    }
    if (url.pathname === "/auth/v1/user" && req.method === "GET") {
      const token = (req.headers.authorization ?? "").replace(/^Bearer /, "");
      try {
        const { payload } = await jwtVerify(token, SECRET);
        return send(res, 200, { id: payload.sub, aud: "authenticated", role: "authenticated", email: payload.email, user_metadata: {}, app_metadata: {} });
      } catch {
        return send(res, 401, { code: 401, error_code: "bad_jwt", msg: "invalid JWT" });
      }
    }
    if (url.pathname === "/auth/v1/.well-known/jwks.json") return send(res, 200, { keys: [] });
    if (url.pathname === "/auth/v1/logout") return send(res, 204);
    // ---- tiện ích cho test
    if (url.pathname === "/__test/last-code") {
      const m = [...outbox].reverse().find((x) => x.email === url.searchParams.get("email"));
      return send(res, m ? 200 : 404, m ?? {});
    }
    if (url.pathname === "/__test/magic-link") {
      // giả lập bấm link trong email: tạo auth code PKCE rồi chuyển về redirect_to?code=…
      const email = url.searchParams.get("email");
      const p = pending.get(email);
      const m = [...outbox].reverse().find((x) => x.email === email);
      if (!p || !m) return send(res, 404, {});
      const code = randomUUID();
      authCodes.set(code, { email, challenge: p.challenge });
      res.writeHead(302, { Location: `${m.redirect_to}?code=${code}` });
      return res.end();
    }
    send(res, 404, { msg: `mock: ${req.method} ${url.pathname} chưa hỗ trợ` });
  } catch (e) {
    send(res, 500, { msg: String(e) });
  }
});
server.listen(PORT, "127.0.0.1", () => console.log(`mock gotrue on ${PORT}`));
