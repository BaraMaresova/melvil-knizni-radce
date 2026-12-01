# Knižní rádce Melvil – MCP konektor

Konektor pro AI aplikace (Claude a další), který zákazníkům doporučuje knihy z melvil.cz podle jejich problému.
Běží jako Node.js server na Railway. Data bere jen z veřejného webu: katalog (WooCommerce Store API) a blog (WordPress API). Katalog drží v paměti, ukládá ho na disk (Railway Volume) a obnovuje ho jednou denně.

## Jak funguje

| Nástroj | Co dělá |
|---|---|
| `najdi_knihy(dotaz, klicova_slova, pocet?)` | Full-textově najde tituly Melvilu. Vrátí `shoda` (silna / castecna / zadna), knihy a balíčky s formáty a odkazy s UTM a související články z blogu. |
| `detail_knihy(id)` | Vrátí popis, všechny formáty s cenami, 3 podobné tituly Melvilu a články z blogu. |

- **Full-text a čeština:** hledání ignoruje diakritiku, odřízne běžné koncovky („návyky“ = „návyků“) a hledá i podle začátku slova („vyhoř…“). Synonyma dodává AI v parametru `klicova_slova`.
- **Sloučení formátů:** papír, e-kniha, audio a kombinace (P+A, P+E+A…) jednoho titulu tvoří jeden záznam se seznamem formátů. Tématické a autorské balíčky mají typ `balicek`. Slovenská vydání jsou vypnutá (`SLOVENSKE_TITULY=1` je zapne).
- **Pravidlo „Melvil první“:** je zapsané v pokynech serveru (`POKYNY` v `src/server.ts`), v popisech nástrojů a v poli `pokyn` v každé odpovědi.

## Nasazení na Railway

1. Railway → **New Project** → **Deploy from GitHub repo** → vyber tento repozitář.
2. Záložka **Variables:** přidej `ADMIN_TOKEN` (libovolné dlouhé heslo). Ostatní proměnné jsou volitelné, viz `.env.example`.
3. **Úložiště katalogu:** na plátně projektu klikni pravým tlačítkem na službu → **Attach Volume** a jako Mount Path zadej `/data`. Konektor si cestu najde sám. Katalog má jednotky MB, takže náklad je zanedbatelný (Volume stojí 0,15 USD za GB měsíčně).
4. Záložka **Settings → Networking:** klikni na **Generate Domain**. Vznikne adresa typu `https://xxx.up.railway.app`.
5. **První start:** katalog se stahuje **cca 5–10 minut**, protože API melvil.cz odpovídá pomalu. Stav ukáže `https://xxx.up.railway.app/stav` (`pripraveno`, `titulu_v_indexu`). Při každém dalším startu se katalog načte z disku za pár sekund a čerstvý se stáhne na pozadí.
6. MCP adresa konektoru: `https://xxx.up.railway.app/mcp`.

Ruční obnova katalogu:
```
curl -X POST https://xxx.up.railway.app/admin/reindex -H "Authorization: Bearer <ADMIN_TOKEN>"
```

## Pojistky

- **Katalog se načítá:** dokud není katalog načtený, nástroje vrátí „katalog se načítá“, ne „žádná shoda“. AI tak nezačne doporučovat knihy jiných nakladatelů.
- **Výpadek webu:** když obnova vrátí méně než polovinu titulů oproti minule, zůstane původní katalog.
- **Rozepsaný soubor:** katalog se na disk zapisuje atomicky, takže po pádu nikdy nezůstane poškozený soubor.

## Vyzkoušení v Claude

Nastavení → Konektory → přidat vlastní konektor → URL `…/mcp`.
V Claude Team ho může pro celý tým přidat vlastník organizace v administraci.
Pak se zeptej třeba „Pořád odkládám důležité věci, jakou knihu mi doporučíš?“.

Bez Claude jde konektor otestovat přes MCP Inspector: `npx @modelcontextprotocol/inspector` (Transport: Streamable HTTP).

## Co ověřit po nasazení

- **Ochrana Cloudflare na melvil.cz:** když v logu Railway uvidíš `Indexace selhala … HTTP 403`, ochrana blokuje stahování katalogu. Pomůže pravidlo ve WAF, které propustí User-Agent `MelvilRadce/1.0`.
- **Kvalita doporučení:** otestovat 20–30 reálných dotazů zákazníků a podle výsledků doladit pokyny v `src/server.ts` a koncovky v `src/czech.ts`.

## Vývoj

- `npm install`, pak `npm run dev` spustí server na http://localhost:3000. Katalog se stáhne z webu.
- `npm test` spustí rychlý test s ukázkovými daty bez internetu.
- `npm run typecheck` zkontroluje typy.

Měření: odkazy mají `utm_source=ai-konektor&utm_medium=mcp&utm_campaign=knizni-radce`, v GA4 se dají vyhodnotit návštěvy i objednávky.
