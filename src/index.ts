import http from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createServer } from "./server";
import { config } from "./config";
import { reindex, posledniIndexace, pocetKnih, nactiZDisku } from "./katalog";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
  "Access-Control-Expose-Headers": "Mcp-Session-Id",
};

async function readBody(req: http.IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : undefined;
}

function sendJson(res: http.ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...CORS });
  res.end(JSON.stringify(data, null, 2));
}

export const app = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://localhost");
  try {
    if (req.method === "OPTIONS") {
      res.writeHead(204, CORS);
      return res.end();
    }

    // MCP endpoint – bezstavový: každý požadavek má vlastní server i transport
    if (url.pathname === "/mcp") {
      if (req.method !== "POST") return sendJson(res, 405, { chyba: "Použij POST" });
      const body = await readBody(req);
      const server = createServer();
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on("close", () => {
        transport.close();
        server.close();
      });
      for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v);
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
      return;
    }

    // Ruční obnova katalogu: POST /admin/reindex, hlavička Authorization: Bearer <ADMIN_TOKEN>
    if (url.pathname === "/admin/reindex") {
      if (req.method !== "POST" || !config.adminToken || req.headers.authorization !== `Bearer ${config.adminToken}`)
        return sendJson(res, 401, { chyba: "Nepovoleno" });
      return sendJson(res, 200, await reindex());
    }

    if (url.pathname === "/" || url.pathname === "/stav") {
      return sendJson(res, 200, {
        sluzba: "Knižní rádce Melvil (MCP konektor)",
        mcp_endpoint: "/mcp",
        pripraveno: pocetKnih() > 0,
        titulu_v_indexu: pocetKnih(),
        ulozeni_na_disk: config.dataDir ? "zapnuto" : "vypnuto (katalog jen v paměti)",
        posledni_indexace: posledniIndexace,
      });
    }

    sendJson(res, 404, { chyba: "Nenalezeno" });
  } catch (e) {
    console.error(e);
    if (!res.headersSent) sendJson(res, 500, { chyba: String(e) });
  }
});

async function obnova() {
  try {
    console.log("Indexace hotová", JSON.stringify(await reindex()));
  } catch (e) {
    console.error("Indexace selhala", e);
  }
}

// Spuštění serveru (nespouští se v testech)
if (process.env.NODE_ENV !== "test") {
  app.listen(config.port, () => console.log(`Knižní rádce běží na portu ${config.port}`));
  // po startu: nejdřív rychle načíst uložený katalog z disku, pak stáhnout čerstvý z webu
  nactiZDisku().then((ok) => {
    console.log(ok ? `Katalog načten z disku (${pocetKnih()} titulů)` : "Uložený katalog není, stahuji z webu");
    obnova();
  });
  setInterval(obnova, config.obnovaHodin * 3600 * 1000).unref();
}
