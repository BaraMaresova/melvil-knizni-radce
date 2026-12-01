// Rychlý test bez internetu: ukázková data místo melvil.cz, skutečný HTTP server a MCP protokol.
// Spuštění: npm test
export {};
process.env.ADMIN_TOKEN = "tajne";
import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
process.env.FEED_CEN = "https://feeds.mergado.com/test-feed.xml";
process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "radce-"));
const { app } = await import("../src/index");
const katalog = await import("../src/katalog");

const prod = (id: number, name: string, short: string, cats: string[], price = "399", purch = true, type = "simple", slug = `kniha-${id}`) => ({
  id, type, name, permalink: `https://www.melvil.cz/${slug}/`, short_description: `<p>${short}</p>`,
  description: `<div><style>.x{color:red}</style><p>${short} Kniha&#8230;</p></div>`, is_purchasable: purch, is_in_stock: true,
  prices: { price, currency_minor_unit: 0 }, categories: cats.map((name) => ({ name })), tags: [], images: [{ src: "https://x/img.jpg" }],
});
const PRODUCTS = [
  prod(65, "Konec prokrastinace", "Proč odkládáme důležité úkoly na poslední chvíli a jak prokrastinaci překonat. Motivace a produktivita.", ["Briquet"]),
  prod(48766, "Atomové návyky", "Jak se zbavit špatných návyků a vybudovat dobré malými denními kroky.", ["Briquet"]),
  prod(100, "Spánek jako lék", "Proč špatně spíte a jak zlepšit spánek. Nespavost, usínání, únava.", ["Zdraví"]),
  prod(101, "Vyhořelý manažer", "Vyhoření, stres a únava v práci: jak se vrátit do formy.", ["Kariéra"]),
  prod(2375198, "The 12 Levers", "Připravovaný titul.", ["Žádná velká věda"], "0", false),
  prod(53850, "Atomové návyky", "", ["Briquet"], "399", true, "ebook", "atomove-navyky-e-kniha"),
  prod(54671, "Atomové návyky", "", ["Briquet"], "399", true, "audio", "atomove-navyky-audio"),
  prod(54739, "Atomové návyky (P+A)", "", ["Briquet"], "742", true, "bundle", "atomove-navyky-pa"),
  prod(9001, "Balíček Jamese Cleara", "Tři knihy o tom, jak budovat dobré návyky a zbavit se zlozvyků.", ["Briquet"], "990", true, "bundle", "balicek-jamese-cleara"),
  prod(9002, "Spánek jako lék", "", ["Zdraví"], "350", true, "sk-ebook", "spanek-sk"),
];
const POSTS = [{ id: 1, link: "https://www.melvil.cz/blog/tipy-proti-prokrastinaci/", date: "2026-10-01T10:00:00",
  title: { rendered: "5 tipů proti prokrastinaci" }, excerpt: { rendered: "<p>Odkládáte úkoly?</p>" }, content: { rendered: "<p>Prokrastinace a motivace…</p>" } }];

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: any, init?: any) => {
  const u = new URL(String(input));
  if (u.hostname === "feeds.mergado.com")
    return new Response(`<?xml version="1.0"?><SHOP><SHOPITEM><ITEM_ID>65</ITEM_ID><PRODUCTNAME>Konec prokrastinace</PRODUCTNAME><PRICE_VAT>339</PRICE_VAT></SHOPITEM>
      <SHOPITEM><ITEM_ID><![CDATA[53850]]></ITEM_ID><PRICE_VAT>339</PRICE_VAT></SHOPITEM></SHOP>`);
  if (!u.hostname.includes("melvil.cz")) return realFetch(input, init);
  const data = u.pathname.includes("/wc/store/") ? PRODUCTS : POSTS;
  return new Response(JSON.stringify(Number(u.searchParams.get("page")) === 1 ? data : []), { headers: { "X-WP-TotalPages": "1" } });
}) as typeof fetch;

await new Promise<void>((r) => app.listen(0, r));
const base = `http://localhost:${(app.address() as any).port}`;
const assert = (c: unknown, msg: string) => { if (!c) { console.error("❌", msg); process.exit(1); } console.log("✅", msg); };
const rpc = async (id: number, method: string, params: any = {}) => {
  const r = await fetch(base + "/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }) });
  return (await r.json()) as any;
};
const nastroj = async (name: string, args: any) => JSON.parse((await rpc(9, "tools/call", { name, arguments: args })).result.content[0].text);

const r0 = await rpc(0, "tools/call", { name: "najdi_knihy", arguments: { dotaz: "odkládám", klicova_slova: ["prokrastinace"] } });
assert(r0.result.isError && r0.result.content[0].text.includes("NEDOPORUČUJ"), "před načtením katalogu: hláška 'katalog se načítá', ne 'žádná shoda'");

assert((await fetch(base + "/admin/reindex", { method: "POST" })).status === 401, "obnova katalogu bez tokenu odmítnuta");
const idx: any = await (await fetch(base + "/admin/reindex", { method: "POST", headers: { Authorization: "Bearer tajne" } })).json();
assert(idx.titulu_v_indexu === 5 && idx.z_toho_balicku === 1, `5 titulů vč. 1 balíčku; formáty sloučeny, zástupný a slovenský titul vynechán (${JSON.stringify(idx)})`);

assert(existsSync(path.join(process.env.DATA_DIR!, "katalog.json")), "katalog uložen na disk");

// simulace restartu: prázdná paměť → načtení z disku
katalog.nactiData([], []);
assert(katalog.pocetKnih() === 0 && (await katalog.nactiZDisku()) && katalog.pocetKnih() === 5, "po restartu se katalog načte z disku");

// pojistka: web vrátí podezřele málo titulů → starý katalog zůstane
const puvodni = PRODUCTS.splice(1);
const spatne = await fetch(base + "/admin/reindex", { method: "POST", headers: { Authorization: "Bearer tajne" } });
PRODUCTS.push(...puvodni);
assert(spatne.status === 500 && katalog.pocetKnih() === 5, "při výpadku webu (málo titulů) zůstává původní katalog");

const init = await rpc(1, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } });
assert(init.result?.instructions?.includes("POUZE knihy z melvil.cz"), "initialize vrací pokyny (Melvil první)");
const ikony = init.result?.serverInfo?.icons ?? [];
assert(ikony.length === 3 && ikony[0].src.startsWith(base), "serverInfo obsahuje ikony gekona s absolutní adresou");
const ik = await fetch(ikony[0].src);
assert(ik.ok && ik.headers.get("content-type") === "image/png" && (await ik.arrayBuffer()).byteLength > 1000, "ikona se servíruje jako PNG");
assert((await fetch(base + "/favicon.ico")).ok, "favicon.ico se servíruje");
const list = await rpc(2, "tools/list");
assert(list.result.tools.map((t: any) => t.name).join() === "najdi_knihy,detail_knihy", "nástroje: najdi_knihy, detail_knihy");

const r1 = await nastroj("najdi_knihy", { dotaz: "pořád všechno odkládám", klicova_slova: ["prokrastinace", "odkládání", "motivace"] });
assert(r1.knihy[0]?.nazev === "Konec prokrastinace" && r1.shoda === "silna", `prokrastinace → Konec prokrastinace (${r1.knihy.map((k: any) => k.nazev)})`);
assert(r1.knihy[0].odkaz.includes("utm_source=ai-konektor"), "odkaz obsahuje UTM");
assert(r1.knihy[0].cena_kc === 339 && r1.knihy[0].bezna_cena_kc === 399, "koncová cena z feedu (339) i běžná cena (399)");
assert(r1.clanky_z_blogu.length === 1, "vrácen článek z blogu");

const r2 = await nastroj("najdi_knihy", { dotaz: "jsem úplně vyhořelá z práce", klicova_slova: ["vyhořelý", "vyčerpání", "stres"] });
assert(r2.knihy[0]?.nazev === "Vyhořelý manažer", "skloňování: vyhořelá/vyhořelý → Vyhořelý manažer");

const r3 = await nastroj("najdi_knihy", { dotaz: "nemůžu spát", klicova_slova: ["spanek", "nespavost"] });
assert(r3.knihy[0]?.nazev === "Spánek jako lék", "bez diakritiky: spanek → Spánek jako lék");

const r4 = await nastroj("najdi_knihy", { dotaz: "oprava karburátoru", klicova_slova: ["karburátor", "motocykl", "seřízení"] });
assert(r4.shoda === "zadna" && r4.knihy.length === 0, "téma mimo nabídku → shoda 'zadna'");

const r6 = await nastroj("najdi_knihy", { dotaz: "chci si vybudovat lepší návyky", klicova_slova: ["návyky", "zlozvyky", "změna"] });
const an = r6.knihy.find((k: any) => k.nazev === "Atomové návyky");
assert(an && an.id === "48766" && an.formaty.map((f: any) => f.format).join() === "papírová kniha,e-kniha,audiokniha,papír + audio",
  `Atomové návyky = jedna kniha se 4 formáty (${an && an.formaty.map((f: any) => f.format)})`);
const ebook = an.formaty.find((f: any) => f.format === "e-kniha");
const audio = an.formaty.find((f: any) => f.format === "audiokniha");
assert(ebook.cena_kc === 339 && audio.cena_kc === null && audio.bezna_cena_kc === 399, "cena formátu z feedu; bez záznamu ve feedu cena_kc = null");
assert(r6.knihy.some((k: any) => k.typ === "balicek" && k.nazev === "Balíček Jamese Cleara"), "tématický balíček nalezen jako typ 'balicek'");

const r5 = await nastroj("detail_knihy", { id: "65" });
assert(r5.nazev === "Konec prokrastinace" && r5.popis && !r5.popis.includes("color"), "detail_knihy vrací popis bez HTML/CSS");

console.log("\nVše prošlo.");
process.exit(0);
