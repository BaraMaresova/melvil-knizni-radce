// Pomocné funkce pro práci s textem z WordPressu/WooCommerce

const ENTITY: Record<string, string> = {
  "&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"',
  "&#039;": "'", "&#8211;": "–", "&#8212;": "—", "&#8222;": "„", "&#8220;": "“",
  "&#8221;": "”", "&#8217;": "’", "&#8230;": "…", "&hellip;": "…",
};

/** Odstraní HTML (vč. <style>/<script>), dekóduje běžné entity a zredukuje mezery. */
export function stripHtml(html: string | undefined | null): string {
  if (!html) return "";
  return html
    .replace(/<(style|script)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/\{[a-z-]+\}/g, " ") // zástupné značky šablony, např. {add-to-cart}
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&[a-z#0-9]+;/gi, (e) => ENTITY[e] ?? " ")
    .replace(/[ \t\r\f\v]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/** Zkrátí text na max. počet znaků, na hranici slova. */
export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const i = cut.lastIndexOf(" ");
  return (i > max * 0.8 ? cut.slice(0, i) : cut) + "…";
}

/** Přidá k odkazu UTM parametry pro měření v GA4. */
export function withUtm(url: string, utm: string): string {
  if (!url) return url;
  return url + (url.includes("?") ? "&" : "?") + utm;
}
