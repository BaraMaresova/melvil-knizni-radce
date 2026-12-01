// Nastavení přes proměnné prostředí (v Railway: záložka Variables)
export const config = {
  port: Number(process.env.PORT || 3000),
  web: process.env.WEB || "https://www.melvil.cz",
  utm: process.env.UTM || "utm_source=ai-konektor&utm_medium=mcp&utm_campaign=knizni-radce",
  // XML feed s koncovými cenami (formát Heureka, např. z Mergada)
  feedCen: process.env.FEED_CEN || "",
  adminToken: process.env.ADMIN_TOKEN || "",
  // složka pro uložení katalogu (Railway Volume); bez ní se katalog drží jen v paměti
  dataDir: process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || "",
  // jak často obnovovat katalog (hodiny)
  // zahrnout slovenská vydání (sk-book, sk-ebook)?
  slovenskeTituly: process.env.SLOVENSKE_TITULY === "1",
  obnovaHodin: Number(process.env.OBNOVA_HODIN || 24),
};
