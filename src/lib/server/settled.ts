/**
 * Returns a settled value or rethrows its error. Pair with Promise.allSettled to run reads in
 * parallel while still reporting errors in a fixed order (for example 403 before 404),
 * whichever read happens to fail first.
 */
export function settledValue<T>(result: PromiseSettledResult<T>): T {
  if (result.status === "rejected") throw result.reason;
  return result.value;
}
