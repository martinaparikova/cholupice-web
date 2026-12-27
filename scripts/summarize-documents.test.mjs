import test from "node:test";
import assert from "node:assert/strict";
import { publicSummary, summarizeResolution } from "./summarize-documents.mjs";
import { summaryHtml } from "./item-summary.mjs";

test("public resolution summary keeps the decision and skips empty fallbacks", () => {
  const text = `
    Rada městské části
    1 . bere na vědomí stanovisko TSK
    2 . souhlasí s odejmutím nově odděleného pozemku parc. č. 346/53 o výměře 926 m2 v k. ú. Cholupice za účelem rozšíření komunikace Libušská.
    3 . ukládá místostarostovi předložit žádost zastupitelstvu
    Poměr hlasů: 9 pro
  `;
  const summary = publicSummary({
    title: "Odejmutí pozemku",
    text,
    readable: true,
    source: "rada",
  });
  assert.match(summary, /346\/53/);
  assert.match(summary, /Libušská/);
  assert.equal(publicSummary({ title: "Odejmutí pozemku", text: "", readable: false, source: "rada" }), "");
});

test("contract summary uses the purpose instead of signature boilerplate", () => {
  const text = `
    Rada městské části
    1 . schvaluje smlouvu o zřízení služebnosti cesty Viz příloha tohoto usnesení
    2 . ukládá vedoucímu odboru předložit smlouvu k podpisu
    Poměr hlasů: 9 pro
    Příloha usnesení Rady městské části Praha 12 č. R-1-019-26
    SMLOUVA O ZŘÍZENÍ SLUŽEBNOSTI CESTY
    Článek II. Vlastnické vztahy a účel smlouvy
    4. Účelem smlouvy je zajistit panujícímu pozemku přístup a příjezd z komunikace U Obce přes vymezenou část služebného pozemku.
    Článek VII. Závěrečná ustanovení
    6. Smluvní strany prohlašují, že si smlouvu před podpisem přečetly.
  `;
  const summary = summarizeResolution(text, "Smlouva o zřízení služebnosti cesty");
  assert.match(summary, /U Obce/);
  assert.doesNotMatch(summary, /přečetly/);
});

test("summary HTML is collapsed and escaped", () => {
  const html = summaryHtml('Rada <nesouhlasí> s výkupem & chaty.');
  assert.match(html, /<details class="item-summary">/);
  assert.match(html, /<summary>Souhrn<\/summary>/);
  assert.match(html, /Rada &lt;nesouhlasí&gt; s výkupem &amp; chaty\./);
  assert.equal(summaryHtml(""), "");
});
