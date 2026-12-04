import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, totpCode, verifyTotp } from "@/lib/totp";
import { renderMarkdown, renderTemplate } from "@/lib/markdown";
import { classifySource, deviceOf, isBot, visitorHash } from "@/lib/analytics";
import { decrypt, encrypt, safeEqual } from "@/lib/crypto";

describe("TOTP (RFC 6238)", () => {
  const secret = base32Encode(Buffer.from("12345678901234567890"));
  it("round-trips base32", () => expect(base32Decode(secret).toString()).toBe("12345678901234567890"));
  it("matches the RFC 6238 SHA-1 test vectors (last 6 digits)", () => {
    expect(totpCode(secret, Math.floor(59 / 30))).toBe("287082");
    expect(totpCode(secret, Math.floor(1111111109 / 30))).toBe("081804");
    expect(totpCode(secret, Math.floor(1234567890 / 30))).toBe("005924");
  });
  it("verifies within ±1 step and rejects others", () => {
    const now = 1234567890_000;
    expect(verifyTotp(secret, "005924", now)).toBe(true);
    expect(verifyTotp(secret, "005924", now + 30_000)).toBe(true);
    expect(verifyTotp(secret, "005924", now + 90_000)).toBe(false);
    expect(verifyTotp(secret, "abc", now)).toBe(false);
  });
});

describe("Markdown renderer", () => {
  it("escapes raw HTML", () => {
    const h = renderMarkdown('Hello <script>alert(1)</script> <img src=x onerror="a()">');
    expect(h).not.toMatch(/<script|<img src=x/);
    expect(h).toContain("&lt;script&gt;");
  });
  it("neutralises javascript: and data: links", () => {
    expect(renderMarkdown("[x](javascript:alert(1))")).not.toMatch(/javascript:/);
    expect(renderMarkdown("![x](data:text/html,hi)")).toContain('src="#"');
  });
  it("renders the supported subset", () => {
    const h = renderMarkdown("# Title\n\n- **a**\n- *b*\n\n[site](https://example.com)");
    expect(h).toContain('<h2 id="title">Title</h2>');
    expect(h).toContain("<ul><li><strong>a</strong></li><li><em>b</em></li></ul>");
    expect(h).toContain('rel="noopener"');
  });
  it("never emits an h1 and keeps heading levels sequential", () => {
    expect(renderMarkdown("# A\n\n## B\n\n### C")).toBe('<h2 id="a">A</h2>\n<h2 id="b">B</h2>\n<h3 id="c">C</h3>');
  });
  it("template variables cannot inject HTML once rendered", () => {
    const md = renderTemplate("Renter: {{renter.name}} {{missing}}", { "renter.name": "<b onclick=x>Eve</b>" });
    expect(md).toContain("[missing]");
    expect(renderMarkdown(md)).not.toContain("<b ");
  });
});

describe("Analytics", () => {
  it("classifies traffic sources", () => {
    expect(classifySource(null, "fow.test").source).toBe("direct");
    expect(classifySource("https://www.google.com/", "fow.test").source).toBe("organic_search");
    expect(classifySource("https://chatgpt.com/", "fow.test").source).toBe("ai_assistant");
    expect(classifySource("https://www.perplexity.ai/search", "fow.test").source).toBe("ai_assistant");
    expect(classifySource("https://gemini.google.com/app", "fow.test").source).toBe("ai_assistant");
    expect(classifySource("https://l.facebook.com/", "fow.test").source).toBe("social");
    expect(classifySource("https://fow.test/rvs", "fow.test").source).toBe("internal");
    expect(classifySource("https://blog.example.org/", "fow.test").source).toBe("referral");
    expect(classifySource("https://x", "fow.test", "Newsletter").source).toBe("utm:newsletter");
  });
  it("visitor hash is stable within a day and not the IP", () => {
    const a = visitorHash("203.0.113.5", "UA");
    expect(a).toBe(visitorHash("203.0.113.5", "UA"));
    expect(a).not.toContain("203");
    expect(a).not.toBe(visitorHash("203.0.113.6", "UA"));
  });
  it("detects devices and bots", () => {
    expect(deviceOf("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)")).toBe("mobile");
    expect(isBot("Googlebot/2.1")).toBe(true);
    expect(isBot("Mozilla/5.0 (Windows NT 10.0)")).toBe(false);
  });
});

describe("Crypto", () => {
  it("encrypts with authentication", () => {
    const c = encrypt("JBSWY3DPEHPK3PXP");
    expect(c).not.toContain("JBSWY3DP");
    expect(decrypt(c)).toBe("JBSWY3DPEHPK3PXP");
    const tampered = c.slice(0, -2) + (c.endsWith("A") ? "BB" : "AA");
    expect(() => decrypt(tampered)).toThrow();
  });
  it("compares safely", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});
