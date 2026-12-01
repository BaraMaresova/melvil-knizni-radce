// Nastavení přes proměnné prostředí (v Railway: záložka Variables)
export const config = {
  port: Number(process.env.PORT || 3000),
  web: process.env.WEB || "https://www.melvil.cz",
  utm: process.env.UTM || "utm_source=ai-konektor&utm_medium=mcp&utm_campaign=knizni-radce",
  adminToken: process.env.ADMIN_TOKEN || "",
  // jak často obnovovat katalog (hodiny)
  // zahrnout slovenská vydání (sk-book, sk-ebook)?
  slovenskeTituly: process.env.SLOVENSKE_TITULY === "1",
  obnovaHodin: Number(process.env.OBNOVA_HODIN || 24),
};
