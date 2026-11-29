declare module "virtual:lighthouse-skills" {
  /** Every served skill file, keyed `<skill>/<path>`, built in by the build's skills plugin. */
  const files: Readonly<Record<string, Uint8Array>>;
  export default files;
}
