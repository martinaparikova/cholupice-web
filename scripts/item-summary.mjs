export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function summaryHtml(text) {
  const summary = String(text || "").trim();
  if (!summary) return "";
  return `<details class="item-summary"><summary>Souhrn</summary><p>${escapeHtml(summary)}</p></details>`;
}

export function documentIdFromUrl(url) {
  try {
    return new URL(url, "https://www.praha12.cz").searchParams.get("id_dokumenty") || "";
  } catch {
    return "";
  }
}
