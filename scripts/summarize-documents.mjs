const CZECH_MARKS = /[áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ]/g;
const LETTER = "A-Za-zÁČĎÉĚÍŇÓŘŠŤÚŮÝŽáčďéěíňóřšťúůýž";
const BOILERPLATE_RE =
  /podatelna@praha12|bankovní spojení|IČO:\s*00231151|ID\s*DS:|Generála Šišky 2375|odvolání jen proti|nabylo právní moci|za správnost vyhotovení|ÚŘAD MĚSTSKÉ ČÁSTI ODBOR/i;

const UNSPACE_PHRASES = [
  "návrh opatření obecné povahy",
  "opatření obecné povahy",
  "jednotné environmentální stanovisko",
  "záměr pronajmout",
  "záměr směny",
  "povolení záměru",
  "povolení stavby",
  "bere na vědomí",
  "vyhrazuje si",
  "konstatuje, že",
  "nesouhlasí",
  "neschvaluje",
  "schvaluje",
  "souhlasí",
  "konstatuje",
  "stanovuje",
  "pověřuje",
  "jmenuje",
  "zřizuje",
  "vydává",
  "ukládá",
  "povoluje",
  "prodlužuje",
  "odvolává",
  "vyhlašuje",
  "volí",
  "ruší",
].sort((a, b) => b.length - a.length);

const DECISION_VERBS =
  "schvaluje|souhlasí|nesouhlasí|neschvaluje|bere na vědomí|konstatuje,? že|konstatuje|stanovuje|zřizuje|volí|jmenuje|pověřuje|vyhrazuje si|vydává|ruší|odvolává";

export function collapse(text) {
  return String(text || "")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function spacedPhrase(phrase) {
  return phrase
    .split("")
    .map((char) => {
      if (char === " ") return "\\s+";
      if (char === ",") return "\\s*,\\s*";
      return `${char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*`;
    })
    .join("")
    .replace(/\\s\*$/, "");
}

export function unsparceLetters(text) {
  let value = String(text || "");
  for (const phrase of UNSPACE_PHRASES) {
    value = value.replace(new RegExp(spacedPhrase(phrase), "gi"), phrase);
  }
  return value.replace(
    new RegExp(`(^|[\\n\\r])([ \\t]*(?:\\d+[ \\t]*\\.[ \\t]*)?)((?:[${LETTER}][ \\t]+){3,}[${LETTER}])`, "g"),
    (_, start, prefix, chunk) => `${start}${prefix}${chunk.replace(/[ \t]+/g, "")}`,
  );
}

export function isReadableText(text) {
  const value = String(text || "");
  if (value.length < 40) return false;
  const controls = [...value].filter((char) => char.charCodeAt(0) < 32 && !"\n\t\r".includes(char)).length;
  if (controls / value.length > 0.008) return false;
  const marks = (value.match(CZECH_MARKS) || []).length;
  if (marks < 8 && value.length > 250) return false;
  return true;
}

function clip(text, max = 50000) {
  const value = collapse(text)
    .replace(/\s*Viz (?:neveřejná |veřejná )?příloha(?: č\. \d+)? tohoto usnesení/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (value.length <= max) return value;
  const cut = value.slice(0, max);
  const lastStop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("; "), cut.lastIndexOf(" • "));
  return `${(lastStop > 280 ? cut.slice(0, lastStop + 1) : cut).trim()}…`;
}

function looksLikeBoilerplate(text) {
  return !text || BOILERPLATE_RE.test(text) || text.length < 35;
}

function normalizeText(value) {
  return collapse(value)
    .toLocaleLowerCase("cs")
    .replace(/[.:;,\s]+$/g, "")
    .replace(/\s+/g, " ");
}

export function sameAsTitle(summary, title) {
  const left = normalizeText(summary).replace(/\s*agenda:\s*.+$/i, "").trim();
  const right = normalizeText(title);
  if (!left || !right) return false;
  if (left === right) return true;
  return left.startsWith(right) && left.slice(right.length).replace(/[.\s]/g, "").length < 8;
}

export function fallbackSummary(title, agenda) {
  if (agenda) {
    return "Z PDF se nepodařilo vytáhnout delší souhrn. Podrobnosti jsou v přiloženém dokumentu.";
  }
  return "Z PDF se nepodařilo vytáhnout delší souhrn. Podrobnosti jsou v přiloženém dokumentu.";
}

function normalizeDecisionVerb(text) {
  const value = collapse(text)
    .replace(/\s+,/g, ",")
    .replace(/,\s*/g, ", ");
  return value
    .replace(/^schvaluje/i, "Schvaluje")
    .replace(/^souhlasí/i, "Souhlasí")
    .replace(/^nesouhlasí/i, "Nesouhlasí")
    .replace(/^neschvaluje/i, "Neschvaluje")
    .replace(/^bere na vědomí/i, "Bere na vědomí")
    .replace(/^konstatuje, že/i, "Konstatuje, že")
    .replace(/^konstatuje/i, "Konstatuje")
    .replace(/^stanovuje/i, "Stanovuje")
    .replace(/^zřizuje/i, "Zřizuje")
    .replace(/^volí/i, "Volí")
    .replace(/^jmenuje/i, "Jmenuje")
    .replace(/^pověřuje/i, "Pověřuje")
    .replace(/^vyhrazuje si/i, "Vyhrazuje si")
    .replace(/^vydává/i, "Vydává")
    .replace(/^ruší/i, "Ruší")
    .replace(/^odvolává/i, "Odvolává");
}

function annexExcerpt(flat) {
  const index = flat.search(/Příloha usnesení/i);
  if (index === -1) return "";
  return collapse(
    flat
      .slice(index)
      .split(/Doba zveřejnění:|Městská část Praha 12, Úřad městské části|podatelna@praha12|Článek VII|V Praze dne|smluvní strany prohlašují/i)[0]
      .replace(/Příloha usnesení[\s\S]{0,80}?(?:R-|Z-)\S+/i, " ")
      .replace(/Strana \d+(?: \(celkem \d+\))?/gi, " ")
      .replace(/#\d+@\d+@/g, " "),
  ).slice(0, 20000);
}

function contractPurpose(flat) {
  const match = flat.match(/Účelem smlouvy je[\s\S]{12,500}?[.]/i)
    || flat.match(/Účel smlouvy[\s\S]{12,500}?[.]/i);
  return match ? collapse(match[0]) : "";
}

export function summarizeResolution(text, title) {
  const flat = unsparceLetters(collapse(unsparceLetters(text)));
  const starts = [...flat.matchAll(/(?:Rada|Zastupitelstvo)\s+městské\s+části/gi)];
  const start = starts.length ? starts[starts.length - 1].index : -1;
  let source = start >= 0 ? flat.slice(start) : flat;
  source = source.split(/Poměr hlasů:|Usnesení zpracováno|Předkladatel:/i)[0];
  source = source.split(/Příloha usnesení/i)[0];

  const decisionRe = new RegExp(
    `\\d+\\s*\\.\\s*((?:${DECISION_VERBS})[\\s\\S]{4,20000}?)(?=\\d+\\s*\\.\\s*(?:${DECISION_VERBS}|ukládá)|$)`,
    "gi",
  );
  const decisions = [...source.matchAll(decisionRe)]
    .map((match) => normalizeDecisionVerb(match[1]))
    .filter((part) => !/^ukládá/i.test(part));
  const preferred = decisions.filter((part) => !/^bere na vědomí/i.test(part));
  let summary = "";
  if (preferred.length) summary = preferred.join(" ");
  else if (decisions.length) summary = decisions.join(" ");
  else summary = clip(source.replace(/^(?:Rada|Zastupitelstvo) městské části\s*/i, ""));

  const purpose = contractPurpose(flat);
  if (purpose && (summary.length < 280 || /schvaluje\s+smlouvu|schvaluje\s+Smlouvu/i.test(summary))) {
    summary = `${summary} ${purpose}`.trim();
  }

  const annex = annexExcerpt(flat);
  const annexUseful = annex
    && !looksLikeBoilerplate(annex)
    && !/Identifikační číslo zprávy|Typ zprávy:|Kontaktní údaje ve věci|DOPLNIT|stejnopisech/i.test(annex);
  if (!purpose && annexUseful && (/příloh/i.test(flat.slice(0, flat.search(/Poměr hlasů:|$/i))) || summary.length < 220)) {
    summary = `${summary} ${annex}`.trim();
  }

  summary = clip(summary);
  if (!summary || sameAsTitle(summary, title)) {
    const fallback = clip(source.replace(/^(?:Rada|Zastupitelstvo) městské části\s*/i, ""));
    if (fallback && !sameAsTitle(fallback, title) && !looksLikeBoilerplate(fallback)) return fallback;
  }
  return summary || fallbackSummary(title, "");
}

function usefulSentences(text) {
  const protectedText = collapse(text).replace(
    /\b(č|odst|písm|Sb|tzv|např|tj|popř|ul|parc|čj|Ing|Mgr|Bc|MUDr|PhDr|a\.s|s\.r\.o|spol)\./gi,
    "$1∯",
  );
  return protectedText
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.replaceAll("∯", "."))
    .filter((sentence) => sentence.length > 45)
    .filter((sentence) => !looksLikeBoilerplate(sentence))
    .filter((sentence) => !/podle §|ve znění pozdějších|dále jen|správní řád|IČO|e-mail:|telefon:/i.test(sentence))
    .slice(0, 20)
    .join(" ");
}

function firstMatch(flat, patterns) {
  for (const pattern of patterns) {
    const match = flat.match(pattern);
    if (!match) continue;
    const raw = String(match[1] || match[0]).split(/Odůvodnění:|Poučení:|Řízení o povolení|Tato stavba je podmiňující|Účastníci řízení/i)[0];
    const value = clip(raw);
    if (value && !BOILERPLATE_RE.test(value) && value.length > 50) return value;
  }
  return "";
}

export function summarizeNotice(text, title, agenda) {
  const flat = unsparceLetters(collapse(unsparceLetters(text)));

  const extracted = firstMatch(flat, [
    /((?:Záměr pronajmout|záměr pronajmout)[\s\S]{20,4000}?)(?:Podle výše|Podle §|Doba zveřejnění)/i,
    /((?:Záměr směny|záměr směny)[\s\S]{20,6000}?)(?:Podle §|Doba zveřejnění)/i,
    /((?:stanovení (?:přechodné |místní )?úpravy provozu|pro stanovení místní úpravy provozu)[\s\S]{40,8000}?)(?:Odůvodnění|Poučení|$)/i,
    /(k záměru[\s\S]{10,4000}?jednotné environmentální stanovisko\.[\s\S]{0,4000}?)(?:Odůvodnění|Poučení|$)/i,
    /((?:povoluje stavbu|vydává povolení záměru|prodlužuje platnost)[\s\S]{20,8000}?)(?:Odůvodnění|Poučení|Řízení o povolení|$)/i,
    /(nazvaného jako:\s*[„"][^“"]+[“"][\s\S]{10,4000}?)(?:Odůvodnění|Poučení|Řízení o povolení|$)/i,
    /Výroková část:\s*([\s\S]{80,8000}?)(?:Odůvodnění|Poučení|Řízení o povolení|$)/i,
    /(vyhlašuje[\s\S]{0,40}?výběrové řízení[\s\S]{10,250}?Stručné vymezení pracovní náplně:[\s\S]{20,2500}?Předpokládaný termín nástupu:[\s\S]{0,200}?)(?:Požadavky|$)/i,
    /(konkurzní řízení[\s\S]{20,2500}?Předpokládaný nástup[\s\S]{0,200}?)(?:Požadavky:|Přihlášky|$)/i,
    /(Předmětem dražby jsou[\s\S]{10,1200}?Výsledná cena[\s\S]{0,800}?Kč)/i,
    /((?:stanovuje|povoluje|oznamuje|vyhlašuje|prodlužuje platnost)[\s\S]{20,8000}?)(?:Odůvodnění|Poučení|Účastníci řízení|$)/i,
  ]);
  if (extracted && !sameAsTitle(extracted, title)) return extracted;

  const generic = clip(usefulSentences(flat));
  if (generic && !sameAsTitle(generic, title)) return generic;
  return fallbackSummary(title, agenda);
}

export function summarizeItem({ title, agenda, text, readable, source }) {
  if (readable && isReadableText(text)) {
    const summary = source === "rada" || source === "zastupitelstvo"
      ? summarizeResolution(text, title)
      : summarizeNotice(text, title, agenda);
    if (summary && !looksLikeBoilerplate(summary) && !sameAsTitle(summary, title)) {
      if (summary.length < 90) return `${summary}. Podrobnosti jsou v příloze usnesení.`;
      return summary;
    }
    const generic = clip(usefulSentences(unsparceLetters(text)));
    if (generic && !sameAsTitle(generic, title)) return generic;
  }
  return fallbackSummary(title, agenda);
}

function sanitizePublic(text) {
  return collapse(text)
    .replace(/\s*Viz (?:neveřejná |veřejná )?příloha(?: č\. \d+)? tohoto usnesení/gi, "")
    .replace(/bydlištěm:\s*[^,.]{3,80}/gi, "")
    .replace(/nar\.:\s*\S+/gi, "")
    .replace(/\*{3,}/g, "")
    .replace(/\[DOPLNIT\]/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function publicSummary({ title, agenda, text, readable, source }) {
  if (!readable || !isReadableText(text)) return "";
  let summary = sanitizePublic(summarizeItem({ title, agenda, text, readable, source }));
  summary = summary
    .replace(/^.*?(?=(?:stanovení |pro stanovení |k záměru |Záměr |Schvaluje|Souhlasí|Nesouhlasí|Neschvaluje|Jmenuje|Ruší))/i, "")
    .replace(/\s+[a-z]\)\s+Osazení dopravního[\s\S]*$/i, "")
    .trim();
  if (!summary || /nepodařilo vytáhnout/i.test(summary) || sameAsTitle(summary, title)) return "";
  if (summary.length < 40) return "";
  return clip(summary, 560);
}
