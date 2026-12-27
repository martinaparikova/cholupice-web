import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const EXTRACTOR = path.join(ROOT, "scripts", "extract_pdf.py");

function pythonCommand() {
  return process.platform === "win32" ? "python" : "python3";
}

export function extractPdfTexts(paths) {
  const files = [...new Set(paths.filter(Boolean))];
  if (!files.length) return Promise.resolve({});
  const batchFile = path.join(ROOT, ".tmp", "extract-batch.json");
  return fs.mkdir(path.dirname(batchFile), { recursive: true })
    .then(() => fs.writeFile(batchFile, JSON.stringify(files), "utf8"))
    .then(() => new Promise((resolve, reject) => {
      const child = spawn(pythonCommand(), [EXTRACTOR, batchFile], {
        cwd: ROOT,
        windowsHide: true,
      });
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (chunk) => {
        stdout += chunk.toString("utf8");
      });
      child.stderr.on("data", (chunk) => {
        stderr += chunk.toString("utf8");
      });
      child.on("error", reject);
      child.on("close", (code) => {
        if (code !== 0) reject(new Error(stderr || `extract_pdf.py skončil kódem ${code}`));
        else resolve(JSON.parse(stdout));
      });
    }));
}

export function extractedResult(extracted, filePath) {
  return extracted[filePath]
    || extracted[filePath.replaceAll("\\", "/")]
    || extracted[path.resolve(filePath)]
    || {};
}
