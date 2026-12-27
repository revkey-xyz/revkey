/* Errors that reach a public response or the server log are reduced to a fixed word here. */

export type PublicFailure = "rpc busy" | "answer too large" | "failed";

/** A fixed word for an error, never its text. */
export function classify(e: unknown): PublicFailure {
  const m = String((e as Error)?.message ?? e ?? "");
  if (/\b429\b|busy|too many requests|rate limit/i.test(m)) return "rpc busy";
  if (/too many logs|more than \d+ (results|logs)|too large|response size/i.test(m)) return "answer too large";
  return "failed";
}

/** Logs what kind of error it was (never its text: it can carry a pasted address or a provider key) and returns "<where>: <fixed status>" for a public response. */
export function publicError(where: string, e: unknown): string {
  const kind = classify(e);
  console.error(`[revkey] ${where}: ${kind}`);
  return `${where}: ${kind}`;
}
