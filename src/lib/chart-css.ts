// Restrict CSS identifiers and color values even if a future chart uses stored data.
const identifier = /^[a-zA-Z0-9_-]+$/;
const colorValue =
  /^(?:#[a-fA-F0-9]{3,8}|[a-zA-Z]+|(?:hsl|hsla|rgb|rgba|oklch|oklab)\([\d\s.,%/+-]+\)|var\(--[a-zA-Z0-9_-]+\))$/;

export function chartColorDeclaration(key: string, color: string | undefined): string {
  if (!identifier.test(key) || !color || !colorValue.test(color)) return "";
  return `  --color-${key}: ${color};`;
}

export function chartSelector(id: string): string {
  return `[data-chart="${id.replace(/[^a-zA-Z0-9_-]/g, "")}"]`;
}
