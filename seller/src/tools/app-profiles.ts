import { apiGet, apiPatch, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * A developer's own app PROFILE in the directories (/seller-apps,
 * /buyer-apps) and its "Listed publicly" toggle. Needs a token the developer
 * minted for themselves (`apps:read` / `apps:write` are never grantable to a
 * third-party app).
 *
 * Kept apart from tools/apps.ts on purpose: those are reads, and the line they
 * hold still holds — nothing here registers an app, changes its credentials,
 * redirect URIs, scopes or revenue-share terms, or mints a secret. A profile is
 * presentation, and listing an app still goes through Crossly review.
 */
const APP_ID = {
  type: 'string',
  description: 'The app id from Settings → API & developers → OAuth apps (not its clientId).',
} as const;
const nullableString = (description: string) => ({ type: ['string', 'null'], description });

export const appProfileTools: ToolDef[] = [
  {
    name: 'get_my_app_profile',
    operation: 'getDeveloperAppProfile',
    description:
      "Your app's public directory profile: listingStatus (unlisted | pending_review | listed | rejected), " +
      'pendingReviewChanges (material fields changed since Crossly approved it), audience + audienceOverride + ' +
      'inferredAudience, and `preview` — the profile exactly as /seller-apps/<slug> or /buyer-apps/<slug> shows it ' +
      '(capabilities in plain words, revShareSummary, installUrl, docsLinks, installCount, profilePath). Needs apps:read.',
    inputSchema: { type: 'object', properties: { appId: APP_ID }, required: ['appId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/developer/apps/${encodeURIComponent(args.appId as string)}/profile`),
  },
  {
    name: 'update_app_profile',
    operation: 'updateDeveloperAppProfile',
    description:
      "Edit your app's directory profile. Send only the fields to change (absent = keep, null = clear). " +
      "Images (logoUrl, bannerUrl 1600×400, screenshots ≤6) that are not on Crossly's CDN are copied onto it. " +
      'longDescription is markdown (no raw HTML). audience: auto (from scopes) | seller | buyer | both. Renaming a ' +
      'LISTED app or changing its audience sends it back to Crossly review until approved. Needs apps:write.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: APP_ID,
        name: {
          type: 'string',
          maxLength: 80,
          description: 'Display name in the directory (max 80). A rename sends a listed app back to review.',
        },
        developerName: nullableString(
          'Developer or business name (1–80), shown to sellers as "Built by" when they connect your app. null clears it ' +
            '(back to your store name). A name passing as Crossly is refused. Changing it on a listed app sends it back to review.',
        ),
        slug: {
          type: 'string',
          description: '3–48 lowercase letters, numbers and dashes: the /seller-apps/<slug> address.',
        },
        tagline: nullableString('One line for the directory card (≤140).'),
        description: nullableString("The consent screen's one-line description (≤500)."),
        longDescription: nullableString('Markdown for the profile body (≤8000).'),
        category: nullableString('A directory category, e.g. Automation, Pricing, Shopping.'),
        audience: {
          type: 'string',
          enum: ['auto', 'seller', 'buyer', 'both'],
          description:
            'Which directory lists it: auto (inferred from its scopes), seller (/seller-apps), buyer (/buyer-apps), both.',
        },
        logoUrl: nullableString('Square icon image URL.'),
        bannerUrl: nullableString('4:1 banner image URL.'),
        screenshots: {
          type: 'array',
          items: { type: 'string' },
          maxItems: 6,
          description: 'Up to 6 https image URLs, in order; each is copied to the Crossly CDN.',
        },
        demoVideoUrl: nullableString('https video link.'),
        homepageUrl: nullableString('https website.'),
        installUrl: nullableString('https URL where your app starts its own install / OAuth.'),
        supportEmail: nullableString('Support email.'),
        supportUrl: nullableString('https support page.'),
        privacyUrl: nullableString('https privacy policy.'),
        termsUrl: nullableString('https terms of service.'),
        docsLinks: {
          description: 'Up to 6 labelled links (setup guide, API docs...) shown on the profile.',
          type: 'array',
          maxItems: 6,
          items: {
            type: 'object',
            properties: { label: { type: 'string', maxLength: 40 }, url: { type: 'string' } },
            required: ['label', 'url'],
            additionalProperties: false,
          },
        },
        pricingNote: nullableString('A pricing line, e.g. "Free up to 50 orders a month".'),
      },
      required: ['appId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { appId, ...body } = args as Record<string, unknown>;
      return apiPatch(`/v1/developer/apps/${encodeURIComponent(appId as string)}/profile`, body);
    },
  },
  {
    name: 'set_app_listed',
    operation: 'updateDeveloperAppListing',
    description:
      'Turn your app\'s "Listed publicly" on or off. On: an app Crossly approved before whose name, scopes and ' +
      'audience are unchanged is listed at once; otherwise it goes to review (pending_review). Off: removed from ' +
      'the directory immediately. Returns the profile with `decision` {status, needsReview, changed}. Needs apps:write.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: APP_ID,
        listed: {
          type: 'boolean',
          description:
            'true lists it publicly (instantly if approved before and unchanged, else to review); false unlists at once.',
        },
      },
      required: ['appId', 'listed'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPut(`/v1/developer/apps/${encodeURIComponent(args.appId as string)}/listing`, {
        listed: Boolean(args.listed),
      }),
  },
];
