/** Wait for `ms` milliseconds. This uses the global `setTimeout`, which Hermes also has. */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
