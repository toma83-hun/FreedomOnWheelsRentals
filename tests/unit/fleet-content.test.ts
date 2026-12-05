import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { validRating } from "../../scripts/import-fleet-content";

const root = path.resolve(import.meta.dirname, "../../content/fleet");

describe("committed fleet content", () => {
  it("validates marketplace ratings", () => {
    expect(validRating({ source: "Outdoorsy", score: 4.95, count: 20, asOf: "2026-12-05" })).toBe(true);
    expect(validRating({ source: "Outdoorsy", score: 5.1, count: 20, asOf: "2026-12-05" })).toBe(false);
    expect(validRating({ source: "", score: 4, count: 20, asOf: "2026-12-05" })).toBe(false);
    expect(validRating({ source: "Outdoorsy", score: 4, count: 0, asOf: "2026-12-05" })).toBe(false);
  });
  it("every listing file parses, has a valid rating if any, and never sets pricing or policy fields", () => {
    for (const slug of existsSync(root) ? readdirSync(root) : []) {
      const f = path.join(root, slug, "listing.json");
      if (!existsSync(f)) continue;
      const d = JSON.parse(readFileSync(f, "utf8"));
      if (d.marketplace_rating) expect(validRating(d.marketplace_rating), slug).toBe(true);
      for (const k of Object.keys(d)) expect(k, `${slug}: ${k}`).not.toMatch(/cents|price|deposit|fee|insurance|cancel|rules|nights/);
      expect(JSON.stringify(d)).not.toMatch(/outdoorsy\.com|cloudinary/i);
    }
  });
});
