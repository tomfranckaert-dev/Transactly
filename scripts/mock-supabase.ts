/**
 * Local stand-in for Supabase (auth + a small PostgREST subset), filled with the fictional demo data.
 * Only for screenshots and UI checks on a machine without the real project. Never deployed.
 *
 *   npx tsx scripts/mock-supabase.ts          # listens on :54321
 *   NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=mock npm run dev
 *
 * Sign in by setting the cookie printed at start-up (scripts/screenshots.ts does this for you).
 */
import http from "node:http";
import { buildDemoData } from "../src/lib/demo-data";

export const MOCK_USER_ID = "00000000-0000-4000-8000-0000000d3e00";
export const MOCK_EMAIL = "demo@example.invalid";
const PORT = Number(process.env.MOCK_PORT ?? 54321);

const user = {
  id: MOCK_USER_ID, aud: "authenticated", role: "authenticated", email: MOCK_EMAIL,
  app_metadata: { provider: "email", is_demo: true }, user_metadata: { name: "Demo Makelaar" },
  created_at: "2026-01-01T00:00:00Z",
};

const b64url = (s: string) => Buffer.from(s).toString("base64url");
export function mockSessionCookie(): { name: string; value: string } {
  const exp = Math.floor(Date.now() / 1000) + 3600 * 24;
  const jwt = `${b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }))}.${b64url(JSON.stringify({ sub: MOCK_USER_ID, email: MOCK_EMAIL, role: "authenticated", aud: "authenticated", exp, app_metadata: user.app_metadata }))}.sig`;
  const session = { access_token: jwt, refresh_token: "mock-refresh", token_type: "bearer", expires_in: 3600 * 24, expires_at: exp, user };
  return { name: "sb-localhost-auth-token", value: `base64-${b64url(JSON.stringify(session))}` };
}

type Row = Record<string, unknown>;
const demo = buildDemoData({ ownerId: MOCK_USER_ID, email: MOCK_EMAIL });
const db: Record<string, Row[]> = {
  agents: [{ ...demo.agent, role: "makelaar" }],
  contacts: demo.contacts, deals: demo.deals, documents: demo.documents, viewings: demo.viewings,
  bids: demo.bids, funda_stats: demo.fundaStats, messages: [], conditions: [], bezichtigingen: [],
  marketing_costs: [], wwft_entries: [], whatsapp_sequences: [], viewings_guests: [], calls: [],
};

const singular = (t: string) => t.replace(/ies$/, "y").replace(/s$/, "");

/** Splits a PostgREST select list on top-level commas. */
function splitTop(s: string): string[] {
  const out: string[] = []; let depth = 0; let cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function project(table: string, rows: Row[], select: string): Row[] {
  const parts = splitTop(select.replace(/\s+/g, ""));
  return rows.map((row) => {
    const out: Row = {};
    for (const p of parts) {
      const m = p.match(/^(?:(\w+):)?(\w+)(?:!(\w+))?\((.*)\)$/);
      if (!m) {
        if (p === "*") Object.assign(out, row);
        else { const [alias, col] = p.includes(":") ? p.split(":") : [p, p]; out[alias!] = row[col!] ?? null; }
        continue;
      }
      const [, alias, target, hint, inner] = m;
      const key = alias ?? target!;
      const targetRows = db[target!] ?? [];
      const fkFromHint = hint?.match(/^\w+?_(\w+)_fkey$/)?.[1];
      const manyToOne = fkFromHint ?? (`${singular(target!)}_id` in row ? `${singular(target!)}_id` : null);
      if (manyToOne) {
        const hit = targetRows.find((r) => r.id === row[manyToOne]);
        out[key] = hit ? project(target!, [hit], inner!)[0] : null;
      } else {
        const back = `${singular(table)}_id`;
        out[key] = project(target!, targetRows.filter((r) => r[back] === row.id), inner!);
      }
    }
    return out;
  });
}

function parseVal(v: string): unknown {
  if (v === "null") return null;
  if (v === "true") return true;
  if (v === "false") return false;
  return v;
}

function applyFilter(rows: Row[], col: string, expr: string): Row[] {
  const i = expr.indexOf(".");
  const op = expr.slice(0, i); const raw = expr.slice(i + 1);
  const cmp = (a: unknown, b: string) => (typeof a === "number" ? a - Number(b) : String(a ?? "").localeCompare(b));
  switch (op) {
    case "eq": return rows.filter((r) => String(r[col]) === String(parseVal(raw)));
    case "neq": return rows.filter((r) => String(r[col]) !== String(parseVal(raw)));
    case "is": return rows.filter((r) => (raw === "null" ? r[col] == null : r[col] === parseVal(raw)));
    case "in": { const set = new Set(raw.replace(/^\(|\)$/g, "").split(",").map((s) => s.replace(/"/g, ""))); return rows.filter((r) => set.has(String(r[col]))); }
    case "gte": return rows.filter((r) => r[col] != null && cmp(r[col], raw) >= 0);
    case "gt": return rows.filter((r) => r[col] != null && cmp(r[col], raw) > 0);
    case "lte": return rows.filter((r) => r[col] != null && cmp(r[col], raw) <= 0);
    case "lt": return rows.filter((r) => r[col] != null && cmp(r[col], raw) < 0);
    case "ilike": { const re = new RegExp("^" + raw.replace(/[%*]/g, ".*") + "$", "i"); return rows.filter((r) => re.test(String(r[col] ?? ""))); }
    case "not": return rows; // not needed for screenshots
    default: return rows;
  }
}

function send(res: http.ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "content-range", ...headers });
  res.end(body === undefined ? "" : JSON.stringify(body));
}

export function startMock(port = PORT) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", `http://localhost:${port}`);
    if (req.method === "OPTIONS") return send(res, 204, undefined);
    if (url.pathname === "/auth/v1/user") return send(res, 200, user);
    if (url.pathname.startsWith("/auth/v1/logout")) return send(res, 204, undefined);
    if (url.pathname.startsWith("/auth/v1/")) return send(res, 200, {});
    const m = url.pathname.match(/^\/rest\/v1\/(\w+)$/);
    if (!m) return send(res, 404, { message: "not found" });
    const table = m[1]!;
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const rowsAll = db[table] ?? (db[table] = []);
      if (req.method === "POST" || req.method === "PATCH" || req.method === "DELETE") {
        const payload = body ? JSON.parse(body) : [];
        const items = (Array.isArray(payload) ? payload : [payload]).map((r: Row) => ({ id: r.id ?? crypto.randomUUID(), created_at: new Date().toISOString(), ...r }));
        if (req.method === "POST") rowsAll.push(...items);
        const single = (req.headers.accept ?? "").includes("vnd.pgrst.object");
        return send(res, 201, single ? items[0] : items);
      }
      let rows = [...rowsAll];
      let select = "*"; let order: string | null = null; let limit: number | null = null;
      for (const [k, v] of url.searchParams) {
        if (k === "select") select = v;
        else if (k === "order") order = v;
        else if (k === "limit") limit = Number(v);
        else if (k === "offset" || k === "columns" || k === "on_conflict") continue;
        else if (k === "or") continue;
        else rows = applyFilter(rows, k, v);
      }
      if (order) {
        const [col, dir] = order.split(",")[0]!.split(".");
        rows.sort((a, b) => String(a[col!] ?? "").localeCompare(String(b[col!] ?? "")) * (dir === "desc" ? -1 : 1));
      }
      const total = rows.length;
      if (limit !== null) rows = rows.slice(0, limit);
      const out = project(table, rows, select);
      const headers = { "content-range": `0-${Math.max(0, out.length - 1)}/${total}` };
      if (req.method === "HEAD") return send(res, 200, undefined, headers);
      if ((req.headers.accept ?? "").includes("vnd.pgrst.object")) {
        return out.length ? send(res, 200, out[0], headers) : send(res, 406, { code: "PGRST116", message: "no rows" });
      }
      send(res, 200, out, headers);
    });
  });
  server.listen(port);
  return server;
}

if (process.argv[1]?.endsWith("mock-supabase.ts")) {
  startMock();
  const c = mockSessionCookie();
  console.log(`Mock Supabase on :${PORT}. Cookie ${c.name}=${c.value.slice(0, 24)}…`);
}
