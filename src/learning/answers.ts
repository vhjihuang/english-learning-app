export function answersMatch(actual: string, expected: string): boolean {
  return actual.trim().toLocaleLowerCase("en-US") === expected.trim().toLocaleLowerCase("en-US");
}
