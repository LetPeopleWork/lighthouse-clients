/** One folder per skill: the folder name, then each file's path inside it (`/`-separated) with its bytes. */
export type SkillTree = Readonly<
  Record<string, Readonly<Record<string, Uint8Array>>>
>;
