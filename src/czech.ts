// Jednoduché zpracování češtiny pro full-text: malá písmena, stop-slova,
// odříznutí běžných koncovek (aby „návyky“, „návyků“, „návyk“ byly stejné slovo)
// a odstranění diakritiky (aby fungovalo i „navyky“).

const STOP = new Set(
  `a aby aj ale ani aniž ano asi až bez bude budem budeš by byl byla byli bylo být co což cz či dál dnes do ho i já jak jako je jeho jej její jen jenom ještě jestli jsem jsi jsme jsou jste k kam kde kdo když ke kterou která které který kteří ku má mám máme máš mé mezi mi mít mně mnou mou můj může my na nad nám námi naše ne nebo nechci nejsem není něco nějak nějaký o od on ona oni ono pak po pod podle pokud pro proč protože před při s se si sice só sobě svůj svých ta tak také takže tam tato te té tedy ten tento ti tím to toho tom tomu tu tuto ty tyto u už v ve více vám vás velmi však všechno vy z za ze že chci chtěl chtěla kniha knihu knihy knize knih doporuč doporučit doporučte poraď hledám potřebuji potřebuju prosím`
    .split(/\s+/),
);

// seřazeno od nejdelších, odřízne se první shoda
const KONCOVKY = [
  "ováním", "ováními", "ovaných", "ovaného",
  "ování", "ovými", "ových", "ového", "atech", "ěmi",
  "ovat", "ovaný", "ovou", "ovém", "ovým", "ému", "ého", "ích", "ími", "ech", "ách", "ami", "ata", "aty", "ama", "ové", "ovi", "ými", "ých", "ení", "ání", "uje", "ují", "uji", "íme", "áme",
  "em", "ém", "ím", "ům", "ám", "ým", "mi", "ou", "at", "it", "ět", "ěl", "ál", "il", "ii", "ie",
  "a", "e", "i", "o", "u", "y", "á", "é", "í", "ý", "ě", "ů",
];

export function bezDiakritiky(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

export function stem(slovo: string): string {
  for (const k of KONCOVKY) {
    if (slovo.endsWith(k) && slovo.length - k.length >= 3) return slovo.slice(0, -k.length);
  }
  return slovo;
}

/** Zpracování jednoho slova pro index i dotaz; null = slovo se ignoruje. */
export function processTerm(term: string): string | null {
  const t = term.toLowerCase();
  if (t.length < 2 || STOP.has(t) || /^\d+$/.test(t)) return null;
  return bezDiakritiky(stem(t));
}
