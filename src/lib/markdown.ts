/**
 * Small, safe Markdown renderer for owner-authored content. All text is HTML-escaped first;
 * only a whitelisted subset of Markdown is turned into tags, and links are restricted to http(s)/mailto/tel/relative.
 * Supported: # headings, paragraphs, - / 1. lists, **bold**, *italic*, [links](url), ![images](url), > quotes, --- rules.
 */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const safeUrl = (u: string) => (/^(https?:\/\/|mailto:|tel:|\/|#)/i.test(u) ? u : "#");

function inline(s: string): string {
  let out = esc(s);
  out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, url) => `<img src="${safeUrl(url)}" alt="${alt}" loading="lazy">`);
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, url) => {
    const u = safeUrl(url);
    const ext = /^https?:\/\//i.test(u);
    return `<a href="${u}"${ext ? ' rel="noopener" target="_blank"' : ""}>${text}</a>`;
  });
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/\*([^*]+)\*/g, "<em>$1</em>");
  return out;
}

export function slugifyHeading(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function renderMarkdown(md: string): string {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  const html: string[] = [];
  let para: string[] = [];
  let list: { type: "ul" | "ol"; items: string[] } | null = null;
  const flushPara = () => { if (para.length) { html.push(`<p>${inline(para.join(" "))}</p>`); para = []; } };
  const flushList = () => { if (list) { html.push(`<${list.type}>${list.items.map((i) => `<li>${inline(i)}</li>`).join("")}</${list.type}>`); list = null; } };
  for (const raw of lines) {
    const line = raw.trimEnd();
    let m: RegExpMatchArray | null;
    if (!line.trim()) { flushPara(); flushList(); continue; }
    if ((m = line.match(/^(#{1,4})\s+(.*)$/))) {
      flushPara(); flushList();
      const lvl = Math.max(2, Math.min(4, m[1].length)); // # and ## → h2, ### → h3 (the page owns the h1)
      html.push(`<h${lvl} id="${slugifyHeading(m[2])}">${inline(m[2])}</h${lvl}>`);
    } else if (/^---+$/.test(line)) { flushPara(); flushList(); html.push("<hr>"); }
    else if ((m = line.match(/^>\s?(.*)$/))) { flushPara(); flushList(); html.push(`<blockquote>${inline(m[1])}</blockquote>`); }
    else if ((m = line.match(/^\s*[-*]\s+(.*)$/))) { flushPara(); if (list?.type !== "ul") { flushList(); list = { type: "ul", items: [] }; } list!.items.push(m[1]); }
    else if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) { flushPara(); if (list?.type !== "ol") { flushList(); list = { type: "ol", items: [] }; } list!.items.push(m[1]); }
    else { flushList(); para.push(line.trim()); }
  }
  flushPara(); flushList();
  return html.join("\n");
}

export function renderTemplate(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_, k) => (k in vars ? vars[k] : `[${k}]`));
}

export function stripMarkdown(md: string): string {
  return md.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[#>*_`-]/g, "").replace(/\s+/g, " ").trim();
}
