/** The rules the server loads its skills under; the build checks the skill folders against the same rules. */
export const SERVED_SKILL_RULES: {
  readonly strict: true;
  readonly limits: { readonly files: number; readonly bytes: number };
} = {
  strict: true,
  limits: {
    files: Number.POSITIVE_INFINITY,
    bytes: Number.POSITIVE_INFINITY,
  },
};
