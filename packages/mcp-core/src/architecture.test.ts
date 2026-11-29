import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { describe, expect, it } from "vitest";

const SOURCE_ROOT = new URL(".", import.meta.url).pathname;
const BUILD_ROOT = resolve(SOURCE_ROOT, "../build");

/** Every production file of mcp-core, including files added later: all .ts under src but the tests. */
const productionFiles = (): readonly string[] =>
  readdirSync(SOURCE_ROOT, { recursive: true, encoding: "utf8" })
    .filter((path) => path.endsWith(".ts") && !path.endsWith(".test.ts"))
    .map((path) => join(SOURCE_ROOT, path));

const importedSpecifiers = (source: string): readonly string[] =>
  [
    ...source.matchAll(
      /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|^\s*import\s+)["']([^"']+)["']/gmu,
    ),
  ].map((match) => match[1] as string);

const isFileSystem = (specifier: string): boolean =>
  /^(node:)?fs(\/promises)?$/u.test(specifier);

const reachesTheBuildShell = (file: string, specifier: string): boolean =>
  specifier.startsWith(".") &&
  `${resolve(dirname(file), specifier)}${sep}`.startsWith(
    `${BUILD_ROOT}${sep}`,
  );

const breachesOf = (file: string): readonly string[] => {
  const source = readFileSync(file, "utf8");
  const where = file.slice(SOURCE_ROOT.length);
  return [
    ...(/\bprocess\.env\b/u.test(source) ? [`${where} reads process.env`] : []),
    ...importedSpecifiers(source).flatMap((specifier) => [
      ...(isFileSystem(specifier) ? [`${where} imports ${specifier}`] : []),
      ...(reachesTheBuildShell(file, specifier)
        ? [`${where} imports the build shell through ${specifier}`]
        : []),
    ]),
  ];
};

describe("mcp-core's production source", () => {
  it("reads no environment, opens no file and never reaches into the build shell", () => {
    const breaches = productionFiles().flatMap(breachesOf);

    expect(
      breaches,
      "mcp-core is shared by every transport: only a transport reads the environment and only the build shell " +
        "reads skills/. Pass the env record in from the transport, and take skill bytes from virtual:lighthouse-skills.",
    ).toEqual([]);
  });
});
