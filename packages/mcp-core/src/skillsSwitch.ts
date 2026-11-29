export const SKILLS_ENABLED_VARIABLE = "LIGHTHOUSE_SKILLS_ENABLED";

export type SkillsSwitch = {
  readonly served: boolean;
  readonly warning?: string;
};

/**
 * The skills are on unless the operator or user sets LIGHTHOUSE_SKILLS_ENABLED to false. A value that is
 * neither true nor false is warned about and keeps the skills on: a typo must not silently remove them,
 * nor stop the server.
 */
export const skillsSwitchOf = (
  env: Readonly<Record<string, string | undefined>>,
): SkillsSwitch => {
  const value = env[SKILLS_ENABLED_VARIABLE]?.trim() ?? "";
  const normalised = value.toLowerCase();
  if (normalised === "false") {
    return { served: false };
  }
  if (normalised === "" || normalised === "true") {
    return { served: true };
  }
  return {
    served: true,
    warning: `${SKILLS_ENABLED_VARIABLE} takes true or false, not "${value}", so the skills are served.`,
  };
};
