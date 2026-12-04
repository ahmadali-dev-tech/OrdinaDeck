const ALLOWED = new Set(["B", "STRONG", "I", "EM", "U", "UL", "OL", "LI", "H2", "H3", "P", "DIV", "BR", "BLOCKQUOTE", "A", "CODE", "PRE", "SPAN"]);
const DROP = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "NOSCRIPT", "TEMPLATE"]);

/** Allowlist sanitizer for note HTML. Parsed in an inert document; only safe tags and http(s) links survive. */
export function sanitize(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const walk = (node: Node) => {
    [...node.childNodes].forEach((ch) => {
      if (ch.nodeType === 3) return;
      if (ch.nodeType !== 1) { ch.remove(); return; }
      const el = ch as Element;
      if (DROP.has(el.tagName)) { el.remove(); return; }
      if (!ALLOWED.has(el.tagName)) { walk(el); el.replaceWith(...el.childNodes); return; }
      [...el.attributes].forEach((a) => { if (!(el.tagName === "A" && a.name === "href" && /^https?:\/\//i.test(a.value))) el.removeAttribute(a.name); });
      if (el.tagName === "A") { el.setAttribute("rel", "noopener noreferrer"); el.setAttribute("target", "_blank"); }
      walk(el);
    });
  };
  walk(doc.body);
  return doc.body.innerHTML;
}
export const plainText = (html: string) => new DOMParser().parseFromString(html, "text/html").body.textContent?.replace(/\s+/g, " ").trim() ?? "";
