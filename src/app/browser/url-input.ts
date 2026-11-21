/** Turns what the user typed into a URL: a URL as is, a bare domain gets https://, anything else is a Google search. */
export function resolveInput(input: string): string {
  const text = input.trim();
  if (/^https?:\/\/\S+$/i.test(text)) return text;
  // ponytail: a bare "word.word" counts as a domain; a search for e.g. "node.js" needs a space or quotes.
  if (/^(localhost|[a-z0-9-]+(\.[a-z0-9-]+)+)(:\d+)?([/?#]\S*)?$/i.test(text)) return `https://${text}`;
  return `https://www.google.com/search?q=${encodeURIComponent(text)}`;
}

/** Host name for a placeholder tab title. */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '') || url;
  } catch {
    return url;
  }
}
