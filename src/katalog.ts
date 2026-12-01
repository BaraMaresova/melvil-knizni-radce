// Katalog a blog: stažení z veřejného API melvil.cz a full-textový index v paměti.
// Bere se jen to, co je veřejně na webu (anotace, popis produktu, perex a začátek článku).

import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import path from "node:path";
import MiniSearch, { type SearchResult } from "minisearch";
import { stripHtml, truncate } from "./text";
import { processTerm } from "./czech";
import { config } from "./config";

export interface Format {
  format: string; // papírová kniha / e-kniha / audiokniha / kombinace
  cena: number | null; // koncová cena na melvil.cz (z feedu), null = neznámá
  bezna_cena: number; // běžná cena (DPC) z API webu
  url: string;
  dostupny: boolean;
}

export interface Kniha {
  id: string;
  typ: "kniha" | "balicek"; // balíček = tématický nebo autorský balíček více knih
  nazev: string;
  url: string; // hlavní produktová stránka
  cena: number | null; // koncová cena hlavní varianty na melvil.cz (z feedu), null = neznámá
  bezna_cena: number; // běžná cena (DPC) hlavní varianty
  dostupna: boolean;
  formaty: Format[];
  kategorie: string;
  stitky: string;
  anotace: string;
  popis: string;
  obrazek: string;
}

export interface Clanek {
  id: string;
  nazev: string;
  url: string;
  datum: string;
  perex: string;
  text: string;
}

interface StoreProduct {
  id: number;
  type: string; // simple = papír, ebook, audio, bundle, sk-book, sk-ebook
  name: string;
  permalink: string;
  short_description: string;
  description: string;
  is_purchasable: boolean;
  is_in_stock: boolean;
  prices: { price: string; currency_minor_unit: number };
  categories: { name: string }[];
  tags: { name: string }[];
  images: { src: string }[];
}

interface WpPost {
  id: number;
  link: string;
  date: string;
  title: { rendered: string };
  excerpt: { rendered: string };
  content: { rendered: string };
}

const UA = "MelvilRadce/1.0 (+https://www.melvil.cz)";

async function fetchAllPages<T>(baseUrl: string, perPage: number, maxPages = 100): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const url = `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}per_page=${perPage}&page=${page}`;
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
    if (res.status === 400 && page > 1) break; // WP vrací 400 za poslední stránkou
    if (!res.ok) throw new Error(`HTTP ${res.status} pro ${url}`);
    const items = (await res.json()) as T[];
    out.push(...items);
    const totalPages = Number(res.headers.get("X-WP-TotalPages") || 0);
    if (items.length < perPage || (totalPages && page >= totalPages)) break;
  }
  return out;
}

// Koncové ceny z feedu (Mergado → Heureka): API webu vrací jen běžnou cenu (DPC), sleva se dopočítává až v šabloně.
let cenyZFeedu = new Map<string, number>();

/** Stáhne XML feed a vrátí mapu ID produktu → koncová cena s DPH. */
export async function nactiCenyZFeedu(url: string): Promise<Map<string, number>> {
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`Feed cen: HTTP ${res.status}`);
  const xml = await res.text();
  const ceny = new Map<string, number>();
  for (const item of xml.split("<SHOPITEM>").slice(1)) {
    const id = item.match(/<ITEM_ID>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/)?.[1];
    const cena = item.match(/<PRICE_VAT>\s*(?:<!\[CDATA\[)?\s*([\d.,]+)/)?.[1];
    if (id && cena) ceny.set(id, Number(cena.replace(",", ".")));
  }
  return ceny;
}

const koncovaCena = (p: StoreProduct): number | null => cenyZFeedu.get(String(p.id)) ?? null;

const cenaKc = (p: StoreProduct) => Number(p.prices?.price || 0) / Math.pow(10, p.prices?.currency_minor_unit || 0);

// Štítky, které jsou interní (marketing) a zákazníkovi nic neřeknou
const INTERNI_STITKY = /remarketing|magenta|partners|cenový hit/i;

// Kombinace formátů mají v názvu příponu, např. „Konec prokrastinace (P+A)“
const PRIPONA_FORMATU = /\s*\((?:[PEA](?:\s*\+\s*[PEA])*|audio\s*\+\s*e-kniha|e-kniha\s*\+\s*audio)\)\s*$/i;
export const klicTitulu = (nazev: string) => stripHtml(nazev).replace(PRIPONA_FORMATU, "").trim().toLowerCase();

function nazevFormatu(p: StoreProduct): string {
  if (p.type === "simple") return "papírová kniha";
  if (p.type === "ebook") return "e-kniha";
  if (p.type === "audio") return "audiokniha";
  const zNazvu = p.name.match(/\(([^)]*)\)\s*$/)?.[1]?.toUpperCase().replace(/\s/g, "") ?? "";
  const slug = p.permalink.replace(/\/$/, "").split("/").pop() ?? "";
  const m = zNazvu.match(/^[PEA+]+$/) ? zNazvu : (slug.match(/-(pae|pea|pa|pe|ae|ea)$/)?.[1].toUpperCase() ?? "");
  if (/komplet/.test(slug) || (m.includes("P") && m.includes("E") && m.includes("A"))) return "papír + e-kniha + audio";
  if (/audio-e-kniha|AUDIO\+E-KNIHA/.test(slug + zNazvu)) return "e-kniha + audio";
  const casti = [m.includes("P") && "papír", m.includes("E") && "e-kniha", m.includes("A") && "audio"].filter(Boolean);
  return casti.length >= 2 ? casti.join(" + ") : "kombinace formátů";
}

const PORADI: Record<string, number> = { simple: 0, ebook: 1, audio: 2, bundle: 3 };
const nejdelsi = (xs: string[]) => xs.reduce((a, b) => (b.length > a.length ? b : a), "");

/** Sloučí produkty jednoho titulu (papír, e-kniha, audio, kombinace) do jedné knihy. */
export function sloucitTituly(produkty: StoreProduct[]): Kniha[] {
  const skupiny = new Map<string, StoreProduct[]>();
  for (const p of produkty) {
    const k = klicTitulu(p.name);
    skupiny.set(k, [...(skupiny.get(k) || []), p]);
  }
  return [...skupiny.values()].map((g) => {
    g.sort((a, b) => (PORADI[a.type] ?? 9) - (PORADI[b.type] ?? 9));
    const hlavni = g[0];
    const jenBalicky = g.every((p) => p.type === "bundle");
    return {
      id: String(hlavni.id),
      typ: jenBalicky ? "balicek" : "kniha",
      nazev: stripHtml(hlavni.name).replace(PRIPONA_FORMATU, "").trim(),
      url: hlavni.permalink,
      cena: koncovaCena(hlavni),
      bezna_cena: cenaKc(hlavni),
      dostupna: g.some((p) => p.is_purchasable && p.is_in_stock),
      formaty: jenBalicky && g.length === 1
        ? []
        : g.map((p) => ({ format: nazevFormatu(p), cena: koncovaCena(p), bezna_cena: cenaKc(p), url: p.permalink, dostupny: Boolean(p.is_purchasable && p.is_in_stock) })),
      kategorie: [...new Set(g.flatMap((p) => (p.categories || []).map((c) => stripHtml(c.name))))].join(" | "),
      stitky: [...new Set(g.flatMap((p) => (p.tags || []).map((t) => stripHtml(t.name))))].filter((t) => !INTERNI_STITKY.test(t)).join(" | "),
      anotace: truncate(nejdelsi(g.map((p) => stripHtml(p.short_description))), 1000),
      popis: truncate(nejdelsi(g.map((p) => stripHtml(p.description))), 6000),
      obrazek: hlavni.images?.[0]?.src || "",
    };
  });
}

export function clanekZPostu(p: WpPost): Clanek {
  return {
    id: String(p.id),
    nazev: stripHtml(p.title?.rendered),
    url: p.link,
    datum: p.date?.slice(0, 10) || "",
    perex: truncate(stripHtml(p.excerpt?.rendered), 500),
    text: truncate(stripHtml(p.content?.rendered), 3000),
  };
}

const SEARCH_OPTIONS = {
  combineWith: "OR" as const,
  prefix: (t: string) => t.length >= 4, // „vyhor“ najde „vyhořelý“ i „vyhoření“
  fuzzy: (t: string) => (t.length >= 7 ? 0.15 : false), // tolerance překlepů u delších slov
};

function novyIndexKnih() {
  return new MiniSearch<Kniha>({
    fields: ["nazev", "anotace", "popis"], // štítky a edice nejsou tematické, do hledání nevstupují
    storeFields: ["id"],
    processTerm,
    searchOptions: { ...SEARCH_OPTIONS, boost: { nazev: 3, anotace: 2, popis: 1 } },
  });
}

function novyIndexClanku() {
  return new MiniSearch<Clanek>({
    fields: ["nazev", "perex", "text"],
    storeFields: ["id"],
    processTerm,
    searchOptions: { ...SEARCH_OPTIONS, boost: { nazev: 3, perex: 2, text: 1 } },
  });
}

// --- stav v paměti ---
let knihy = new Map<string, Kniha>();
let clanky = new Map<string, Clanek>();
let idxKnihy = novyIndexKnih();
let idxClanky = novyIndexClanku();
export let posledniIndexace: Record<string, unknown> | null = null;

/** Naplní index z dodaných dat (používá reindex i testy). */
export function nactiData(k: Kniha[], c: Clanek[]) {
  const nk = novyIndexKnih();
  nk.addAll(k);
  const nc = novyIndexClanku();
  nc.addAll(c);
  // výměna až po úspěšném sestavení – během obnovy se dál hledá ve starém indexu
  knihy = new Map(k.map((x) => [x.id, x]));
  clanky = new Map(c.map((x) => [x.id, x]));
  idxKnihy = nk;
  idxClanky = nc;
}

const souborKatalogu = () => (config.dataDir ? path.join(config.dataDir, "katalog.json") : "");

/** Uloží katalog na disk (Railway Volume), aby se po restartu nemusel stahovat znovu. */
async function ulozNaDisk(k: Kniha[], c: Clanek[]) {
  const f = souborKatalogu();
  if (!f) return;
  await mkdir(path.dirname(f), { recursive: true });
  await writeFile(f + ".tmp", JSON.stringify({ knihy: k, clanky: c, posledniIndexace }));
  await rename(f + ".tmp", f); // atomická výměna – nikdy nezůstane rozepsaný soubor
}

/** Načte katalog z disku po startu serveru. Vrací true, pokud se podařilo. */
export async function nactiZDisku(): Promise<boolean> {
  const f = souborKatalogu();
  if (!f) return false;
  try {
    const d = JSON.parse(await readFile(f, "utf8"));
    if (!Array.isArray(d.knihy) || !d.knihy.length) return false;
    nactiData(d.knihy, d.clanky || []);
    posledniIndexace = { ...(d.posledniIndexace || {}), nacteno_z_disku: true };
    return true;
  } catch {
    return false; // soubor zatím neexistuje nebo je poškozený → stáhne se z webu
  }
}

export async function reindex() {
  const start = Date.now();
  const produkty = await fetchAllPages<StoreProduct>(`${config.web}/wp-json/wc/store/v1/products`, 100);
  if (config.feedCen) {
    try {
      cenyZFeedu = await nactiCenyZFeedu(config.feedCen);
    } catch (e) {
      console.error("Feed cen se nepodařilo načíst, ponechávám předchozí ceny", e); // ceny z minula zůstanou
    }
  }
  // vynecháme položky bez ceny, které nejdou koupit (zástupné/nevydané produkty)
  const k = sloucitTituly(
    produkty
      .filter((p) => config.slovenskeTituly || !p.type.startsWith("sk-"))
      .filter((p) => p.is_purchasable || cenaKc(p) > 0),
  );
  const posty = await fetchAllPages<WpPost>(`${config.web}/wp-json/wp/v2/posts?_fields=id,link,date,title,excerpt,content`, 50);
  const c = posty.map(clanekZPostu);
  // Pojistka: když web vrátí výrazně méně titulů než minule (výpadek, chyba API), starý katalog se ponechá
  if (!k.length || (knihy.size && k.length < knihy.size * 0.5)) {
    throw new Error(`Podezřele málo titulů (${k.length}, dosud ${knihy.size}) – ponechávám původní katalog`);
  }
  nactiData(k, c);
  posledniIndexace = {
    produktu_stazeno: produkty.length,
    titulu_v_indexu: k.length,
    z_toho_balicku: k.filter((x) => x.typ === "balicek").length,
    cen_ve_feedu: cenyZFeedu.size,
    titulu_bez_koncove_ceny: k.filter((x) => x.cena === null).length,
    clanku_v_indexu: c.length,
    trvani_s: Math.round((Date.now() - start) / 1000),
    cas: new Date().toISOString(),
  };
  await ulozNaDisk(k, c).catch((e) => console.error("Uložení katalogu na disk selhalo", e));
  return posledniIndexace;
}

export interface Nalez<T> {
  polozka: T;
  skore: number;
  shodna_slova: string[];
}

function mapuj<T>(res: SearchResult[], zdroj: Map<string, T>): Nalez<T>[] {
  return res
    .map((r) => ({ polozka: zdroj.get(String(r.id))!, skore: r.score, shodna_slova: r.queryTerms }))
    .filter((n) => n.polozka);
}

export function hledejKnihy(dotaz: string, limit: number) {
  return mapuj(idxKnihy.search(dotaz), knihy).slice(0, limit);
}

export function hledejClanky(dotaz: string, limit: number) {
  return mapuj(idxClanky.search(dotaz), clanky).slice(0, limit);
}

export function knihaPodleId(id: string) {
  return knihy.get(id.replace(/\D/g, ""));
}

/** Podobné knihy: hledání podle názvu, štítků a anotace dané knihy. */
export function podobneKnihy(k: Kniha, limit: number) {
  const dotaz = [k.nazev, k.anotace].join(" ");
  return mapuj(idxKnihy.search(dotaz), knihy)
    .filter((n) => n.polozka.id !== k.id)
    .slice(0, limit);
}

export const pocetKnih = () => knihy.size;
