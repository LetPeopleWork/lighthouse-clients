import { describe, expect, it } from "vitest";
import * as core from "./index";

type Switch = { readonly served: boolean; readonly warning?: string };
type SwitchOf = (env: Readonly<Record<string, string | undefined>>) => Switch;

const theSwitchOf = (): SwitchOf => {
  const found = (core as { skillsSwitchOf?: unknown }).skillsSwitchOf;
  expect(
    typeof found,
    "The skills setting must be read by one exported function of mcp-core, shared by every transport. Export skillsSwitchOf(env) returning { served, warning? }.",
  ).toBe("function");
  return found as SwitchOf;
};

const theSettingIs = (value: string | undefined): Switch =>
  theSwitchOf()({ LIGHTHOUSE_SKILLS_ENABLED: value });

describe("the skills setting", () => {
  it.each([
    ["unset", undefined],
    ["empty", ""],
    ["true", "true"],
    ["TRUE", "TRUE"],
    [" True ", " True "],
  ])("serves the skills, without a warning, when it is %s", (_label, value) => {
    const result = theSettingIs(value);

    expect(
      result.served,
      `LIGHTHOUSE_SKILLS_ENABLED=${JSON.stringify(value)} must keep the skills on.`,
    ).toBe(true);
    expect(
      result.warning,
      "A value the server accepts needs no warning.",
    ).toBeUndefined();
  });

  it.each([
    ["false", "false"],
    ["FALSE", "FALSE"],
    ["False", "False"],
    [" false ", " false "],
  ])("turns the skills off when it is %s", (_label, value) => {
    expect(
      theSettingIs(value).served,
      `LIGHTHOUSE_SKILLS_ENABLED=${JSON.stringify(value)} must turn the skills off, whatever its case or surrounding blanks.`,
    ).toBe(false);
  });

  it.each(["maybe", "0", "no", "off", "falsey"])(
    "keeps the skills on and warns, naming %s and the two accepted values, for a value it does not know",
    (value) => {
      const result = theSettingIs(value);

      expect(
        result.served,
        `An unknown value ${value} must not turn the skills off silently; it keeps them on.`,
      ).toBe(true);
      const warning = result.warning ?? "";
      expect(
        [value, "true", "false"].every((part) => warning.includes(part)),
        `The warning must name ${value} and the accepted values true and false; it said ${JSON.stringify(result.warning)}.`,
      ).toBe(true);
    },
  );

  it("ignores every other variable of the environment", () => {
    const result = theSwitchOf()({
      LIGHTHOUSE_URL: "http://127.0.0.1:5000",
      LIGHTHOUSE_SKILLS: "false",
    });

    expect(
      result,
      "Only LIGHTHOUSE_SKILLS_ENABLED controls the skills; with it unset they are served.",
    ).toEqual({ served: true });
  });
});
