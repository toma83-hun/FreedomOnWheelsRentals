/** SECRETS_FILE loader used by the Docker entry point on Cloud Run (scripts/load-secrets.mjs). */
import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadSecretsFile, parseEnv } from "../../scripts/load-secrets.mjs";

describe("secrets file", () => {
  const touched: string[] = [];
  afterEach(() => { for (const k of touched) delete process.env[k]; touched.length = 0; });

  it("parses KEY=VALUE, quotes, export, comments and blank lines; keeps '=' inside values", () => {
    expect(parseEnv(`# comment\n\nA=1\nexport B="two words"\nC='x=y'\nD=postgresql://u:p@h/db?sslmode=verify-full\n  E = spaced \nnot a line\n`)).toEqual({
      A: "1", B: "two words", C: "x=y", D: "postgresql://u:p@h/db?sslmode=verify-full", E: "spaced",
    });
  });

  it("loads into process.env without overriding explicitly set variables", () => {
    const f = join(mkdtempSync(join(tmpdir(), "fow-sec-")), "app.env");
    writeFileSync(f, "FOW_T_NEW=fromfile\nFOW_T_SET=fromfile\n");
    process.env.FOW_T_SET = "explicit"; touched.push("FOW_T_SET", "FOW_T_NEW");
    expect(loadSecretsFile(f)).toBe(1);
    expect(process.env.FOW_T_NEW).toBe("fromfile");
    expect(process.env.FOW_T_SET).toBe("explicit");
  });

  it("does nothing when unset, and fails loudly when set to a missing file", () => {
    expect(loadSecretsFile("")).toBe(0);
    expect(() => loadSecretsFile("/nonexistent/app.env")).toThrow(/does not exist/);
  });
});
