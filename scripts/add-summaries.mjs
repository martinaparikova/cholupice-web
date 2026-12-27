#!/usr/bin/env node
/**
 * Doplní rozklikávací souhrny k položkám z úřední desky a k jednáním Rady
 * a Zastupitelstva. Ve výchozím stavu zpracuje rok 2026 a už hotové souhrny
 * nepřepisuje.
 *
 * Použití:
 *   node scripts/add-summaries.mjs [--year 2026] [--force] [--dry-run]
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { documentIdFromUrl, summaryHtml } from "./item-summary.mjs";
import { extractPdfTexts, extractedResult } from "./pdf-text.mjs";
import { publicSummary } from "./summarize-documents.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const MEETINGS_FILE = path.join(ROOT, "ze-zasedani-rady-a-zastupitelstva", "index.md");
const NOTICE_FILE = path.join(ROOT, "z-uredni-desky", "index.md");
const OVERRIDES_FILE = path.join(ROOT, "scripts", "summary-overrides.json");
const TMP_DIR = path.join(ROOT, ".tmp", "summaries");
const YEAR = (() => {
  const index = process.argv.indexOf("--year");
  return index >= 0 ? process.argv[index + 1] : "2026";
})();
const FORCE = process.argv.includes("--force");
const DRY_RUN = process.argv.includes("--dry-run");
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

async function readOverrides() {
  try {
    return JSON.parse(await fs.readFile(OVERRIDES_FILE, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
}

async function downloadPdf(url, dest) {
  try {
    await fs.access(dest);
    return dest;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/pdf,*/*" },
    redirect: "follow",
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw new Error(`GET ${url} -> ${response.status}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (!buffer.length) throw new Error(`Prázdný dokument: ${url}`);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.writeFile(dest, buffer);
  return dest;
}

function localPdfCandidates(id) {
  return [
    path.join(ROOT, "internal-p12", "pdfs", "rada"),
    path.join(ROOT, "internal-p12", "pdfs", "zastupitelstvo"),
    path.join(ROOT, "internal-p12", "pdfs", "deska"),
  ].map((dir) => ({ dir, id }));
}

async function findLocalPdf(id) {
  for (const { dir } of localPdfCandidates(id)) {
    try {
      const names = await fs.readdir(dir);
      const match = names.find((name) => name.endsWith(`-${id}.pdf`));
      if (match) return path.join(dir, match);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return "";
}

function bestExtract(extracted, files) {
  let best = { text: "", readable: false, chars: 0 };
  for (const file of files) {
    const result = extractedResult(extracted, file);
    const chars = String(result.text || "").length;
    if (result.readable && chars > best.chars) best = { ...result, chars };
    else if (!best.readable && chars > best.chars) best = { ...result, chars };
  }
  return best;
}

function meetingItems(content, year) {
  const items = [];
  const groups = [...content.matchAll(/<ul data-meeting-group data-type="(rada|zastupitelstvo)" data-year="(\d{4})">([\s\S]*?)(?=\n<ul data-meeting-group|\n<!-- \/meeting-groups -->)/g)];
  for (const group of groups) {
    if (group[2] !== year) continue;
    for (const match of group[3].matchAll(/<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>(\s*<details class="item-summary">[\s\S]*?<\/details>)?/g)) {
      const url = match[1].replaceAll("&amp;", "&");
      items.push({
        type: group[1],
        url,
        id: documentIdFromUrl(url),
        title: match[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
        hasSummary: Boolean(match[3]),
        html: match[0],
      });
    }
  }
  return items;
}

function noticeItems(content, year) {
  return [...content.matchAll(/<article class="notice-card"[\s\S]*?<\/article>/g)]
    .map((match) => match[0])
    .filter((article) => article.includes(`data-years="${year}"`))
    .map((article) => ({
      article,
      id: decodeURIComponent((article.match(/data-notice-id="([^"]+)"/) || [])[1] || ""),
      title: ((article.match(/<h2[^>]*>[\s\S]*?<a [^>]*>([\s\S]*?)<\/a>/) || [])[1] || "").replace(/\s+/g, " ").trim(),
      files: [...article.matchAll(/href="(\/assets\/files\/uredni-deska\/[^"]+)"/g)].map((item) => path.join(ROOT, ...item[1].split("/").filter(Boolean))),
      hasSummary: article.includes('class="item-summary"'),
    }));
}

function injectMeetingSummary(content, item, summary) {
  const details = summaryHtml(summary);
  if (!details) return content;
  const escaped = item.html.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(escaped);
  if (item.hasSummary && FORCE) {
    return content.replace(pattern, item.html.replace(/\s*<details class="item-summary">[\s\S]*?<\/details>/, "") + details);
  }
  if (item.hasSummary) return content;
  return content.replace(pattern, `${item.html}${details}`);
}

function injectNoticeSummary(content, item, summary) {
  const details = summaryHtml(summary);
  if (!details) return content;
  let article = item.article;
  if (item.hasSummary && FORCE) {
    article = article.replace(/\s*<details class="item-summary">[\s\S]*?<\/details>/, "");
  } else if (item.hasSummary) {
    return content;
  }
  const updated = article.replace(
    /(<div class="notice-card__metadata">[\s\S]*?<\/div>)/,
    `$1\n      ${details}`,
  );
  return content.replace(item.article, updated);
}

async function run() {
  const overrides = await readOverrides();
  let meetings = await fs.readFile(MEETINGS_FILE, "utf8");
  let notices = await fs.readFile(NOTICE_FILE, "utf8");
  const meetingList = meetingItems(meetings, YEAR).filter((item) => FORCE || !item.hasSummary);
  const noticeList = noticeItems(notices, YEAR).filter((item) => FORCE || !item.hasSummary);
  console.log(`Souhrny za ${YEAR}: jednání ${meetingList.length}, úřední deska ${noticeList.length}.`);

  const pdfJobs = [];
  for (const item of meetingList) {
    if (overrides[item.id]) continue;
    const local = item.id ? await findLocalPdf(item.id) : "";
    const dest = local || path.join(TMP_DIR, `${item.id || "dokument"}.pdf`);
    if (!local && item.url) {
      try {
        await downloadPdf(item.url, dest);
      } catch (error) {
        console.warn(`  ! PDF se nepodařilo stáhnout: ${item.title} (${error.message})`);
        continue;
      }
    }
    pdfJobs.push({ kind: "meeting", item, files: [dest] });
  }
  for (const item of noticeList) {
    if (overrides[`notice:${item.id}`]) continue;
    pdfJobs.push({ kind: "notice", item, files: item.files.filter((file) => file.toLowerCase().endsWith(".pdf")) });
  }

  const files = pdfJobs.flatMap((job) => job.files);
  const extracted = files.length ? await extractPdfTexts(files) : {};

  for (const job of pdfJobs) {
    const result = bestExtract(extracted, job.files);
    const summary = publicSummary({
      title: job.item.title,
      text: result.text || "",
      readable: Boolean(result.readable),
      source: job.kind === "meeting" ? job.item.type : "deska",
    });
    job.summary = summary;
  }

  for (const item of meetingList) {
    const summary = overrides[item.id] || pdfJobs.find((job) => job.item === item)?.summary || "";
    if (!summary) {
      console.warn(`  ! Bez souhrnu: ${item.title}`);
      continue;
    }
    meetings = injectMeetingSummary(meetings, item, summary);
    console.log(`  + ${item.type} ${item.id}: ${summary.slice(0, 110)}${summary.length > 110 ? "…" : ""}`);
  }

  for (const item of noticeList) {
    const summary = overrides[`notice:${item.id}`] || pdfJobs.find((job) => job.item === item)?.summary || "";
    if (!summary) {
      console.warn(`  ! Bez souhrnu: ${item.title}`);
      continue;
    }
    notices = injectNoticeSummary(notices, item, summary);
    console.log(`  + deska: ${summary.slice(0, 110)}${summary.length > 110 ? "…" : ""}`);
  }

  if (DRY_RUN) {
    console.log("--dry-run: stránky nebyly zapsány.");
    return;
  }
  await fs.writeFile(MEETINGS_FILE, meetings, "utf8");
  await fs.writeFile(NOTICE_FILE, notices, "utf8");
  console.log("Souhrny zapsány.");
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
