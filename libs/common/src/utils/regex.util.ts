/** Makes typed text safe to use inside a search pattern, so "a+b(" is searched literally. */
export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
