/**
 * Which tools hand part of the seller's request to an AI model that Crossly does not run, what that model receives,
 * and who runs it. `tools/list` serves the sentence at the end of the tool's description in every toolset
 * (annotations.ts listedTool); the compact default list never cuts it (compact.ts).
 *
 * Why: the directories that list this server require it. Anthropic's Connectors Directory (rejection of 2026-12-28):
 * when another AI model writes the answer, the listing, README or tool description must say so and name the company
 * or service that runs it; "AI assistant" alone is not enough.
 *
 * The facts, as the api stands (check them again before changing a sentence):
 *   - Crossly runs no hosted language model of its own for these tools and has no server-side provider key
 *     (docs/LAUNCH_ENV.md "Dead": ANTHROPIC_API_KEY and OPENAI_API_KEY are gone). Every call goes through
 *     `getResolvedClient` (packages/api-kit/src/lib/ai-provider/resolve.ts), which builds a client for the provider
 *     whose key the seller saved in Crossly (Settings > Integrations, or /v1/ai/keys) and throws `no_key` when there
 *     is none. So the company is the one the SELLER chose, from AI_PROVIDERS in ai-provider/registry.ts.
 *   - magic_scan: api-scan services/magic-list/vision-aspects.ts (action magic-list-vision-aspects, up to 6 photos
 *     sent inline; skipped without a key). Its marketplace image search goes through Scrapely SERP
 *     (api-platform-exec lib/comps/scrapely/), a search service, not a language model. Reading printed text
 *     (PaddleOCR) and image matching (CLIP) run on Crossly's own servers.
 *   - magic_synthesize: api-scan services/magic-list/synthesize/llm.ts (action magic-list-synthesize; without a key
 *     the draft is a fixed merge of the matched fields).
 *   - listing_magic_fill: api-listings services/listings/magic-fill.ts (same action; without a key only the fixed
 *     lookups run).
 *   - inbox_ai_suggest: api-kit lib/ai.ts suggestReply (action inbox-suggest-reply; without a key the call fails).
 *   - import_listing_by_url, start_import: api-listings services/import-listings/_ai-adjudicate.ts (action
 *     import-merge-adjudicate), only for a possible duplicate the local checks could not settle.
 *   - crosspost_listing, update_listing: api-scan services/magic-list/synthesize/resolve-taxonomy/
 *     offerup-attributes.ts, OfferUp only: it picks the attribute values. Nothing writes or translates a title or a
 *     description when publishing.
 * Tools that only READ what an earlier AI run stored (magic_get_draft, list_recent_magic_scans) say so in plain words
 * and call no model. Duplicate checks, search, listing issues, readiness, category lookups and analytics call none.
 *
 * Wording rules: name the companies; say what is sent; say what happens with no provider set. Keep each sentence
 * short: the whole default list has a size limit (__tests__/directory-size.test.ts).
 * `__tests__/ai-disclosure.test.ts` holds the list of companies equal to the README's and the instructions'.
 */

/** The companies a seller can choose, as the api's AI_PROVIDERS registry labels them, and their own endpoint. */
export const AI_PROVIDER_COMPANIES = [
  'OpenAI',
  'Anthropic',
  'Google',
  'Groq',
  'OpenRouter',
  'xAI',
  'Together AI',
] as const;

/** "OpenAI, Anthropic, ..., Together AI or their own endpoint" (the seller's: an OpenAI-compatible URL). */
export const AI_PROVIDER_LIST = `${AI_PROVIDER_COMPANIES.join(', ')} or their own endpoint`;

// "or the partner that manages it": a partner-managed seller with no key of their own runs on the partner's key
// (api-kit lib/ai-provider/keys-store.ts partnerFallbackKey).
const BY = `an AI model run by the AI provider set for the seller's account, by the seller or by the partner that manages it (${AI_PROVIDER_LIST})`;

/** Tool name → the sentence(s) its description ends with. */
export const AI_TOOL_NOTES: Readonly<Record<string, string>> = {
  magic_scan: `AI: size, brand and material are read from the photos by ${BY}, which receives up to 6 photos (and writes the draft in automatic mode, if the seller turned that on). With none set, no outside AI model is used. The main photo also goes to an image search service, to find matching marketplace listings.`,
  magic_synthesize: `AI: the draft (title, description, category, item specifics) is written by ${BY}, which receives the matched listings' details, the main photo and the seller's note. With none set, the draft is a plain merge of the matched fields.`,
  listing_magic_fill: `AI: categories and attributes the fixed lookups cannot resolve are chosen by ${BY}, which receives the listing's fields and the seller's note. With none set, only the fixed lookups run.`,
  inbox_ai_suggest: `AI: the suggested reply is written by ${BY}, which receives the conversation's messages and the linked item's title, price, brand, condition and description. With none set, the call fails. Nothing is sent to the buyer.`,
  import_listing_by_url: `AI: when the listing may duplicate one the seller has and Crossly's own checks cannot tell, ${BY} decides, from both listings' title, brand, size, condition and photo. With none set, the seller reviews the pair.`,
  start_import: `AI: when an imported listing may duplicate one the seller has and Crossly's own checks cannot tell, ${BY} decides, from both listings' title, brand, size, condition and photo. With none set, the seller reviews such pairs.`,
  crosspost_listing: `AI: for OfferUp only, attribute values are picked by ${BY} from the item's details. With none set, they stay blank. No title or description is written by AI.`,
  magic_get_draft:
    'Reads a stored draft and calls no AI model; the draft may have been written by one (see magic_synthesize).',
  list_recent_magic_scans: 'Reads stored scan results and calls no AI model.',
  update_listing: `AI: for OfferUp only, attribute values are picked by ${BY} from the item's details. With none set, they stay blank. No title or description is written by AI.`,
};

/** The sentence(s) for a tool, when part of its work is done by an outside AI model. */
export function aiDisclosure(name: string): string | undefined {
  return AI_TOOL_NOTES[name];
}

/** A tool's description with its AI sentence at the end. */
export function withAiDisclosure(name: string, description: string): string {
  const note = aiDisclosure(name);
  return note ? `${description} ${note}` : description;
}

/**
 * Tools that only read what an earlier run stored: no model is called, but the text they return may have been written
 * by one, so they say so too.
 */
export const AI_OUTPUT_READERS: readonly string[] = ['magic_get_draft', 'list_recent_magic_scans'];

/**
 * The sentence for the server instructions (hosted.ts) and the discovery card: which of the served tools send
 * something to an outside AI model, and who runs it. Empty when none of them does.
 */
export function aiServerNote(servedToolNames: Iterable<string>): string {
  const served = new Set(servedToolNames);
  const names = Object.keys(AI_TOOL_NOTES).filter((name) => !AI_OUTPUT_READERS.includes(name) && served.has(name));
  if (names.length === 0) return '';
  return (
    `AI models: ${names.join(', ')} send part of the request to an AI model run by the AI provider set for ` +
    `the seller's account, by the seller or by the partner that manages it (${AI_PROVIDER_LIST}); with none set, no outside AI model is used. Each of these tools ` +
    `says what it sends.`
  );
}
