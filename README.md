# Knižní rádce Melvil – MCP konektor

Konektor pro AI asistenty (Claude a další aplikace s podporou MCP), který pomáhá najít knihu nakladatelství [Jan Melvil Publishing](https://www.melvil.cz) jako odpověď na konkrétní problém nebo situaci. Například „pořád všechno odkládám“ nebo „chci začít investovat“.

## Co umí

| Nástroj | Popis |
|---|---|
| `najdi_knihy` | Najde knihy a balíčky z melvil.cz, které odpovídají problému uživatele. Vrátí anotaci, formáty (papírová kniha, e-kniha, audiokniha, kombinace), cenu a odkaz na knihu a k tomu související články z blogu Melvilu. |
| `detail_knihy` | Podrobnosti o konkrétní knize: popis, všechny formáty s cenami, podobné tituly a články z blogu. |

## Zásady doporučování

- Přednost mají vždy knihy z nabídky melvil.cz. Knihu jiného nakladatele asistent doporučí jen tehdy, když Melvil na dané téma žádnou nemá, a řekne to otevřeně.
- Doporučení vychází jen z veřejných informací na webu melvil.cz: anotací, popisů produktů a článků z blogu. Konektor nepracuje s obsahem knih.
- Ceny odpovídají cenám na melvil.cz.

## Technicky

- Node.js server s rozhraním MCP (Streamable HTTP, endpoint `/mcp`), bez přihlašování a pouze pro čtení.
- Full-textové vyhledávání upravené pro češtinu: ignoruje diakritiku a skloňování.
- Katalog a blog se automaticky obnovují jednou denně.
