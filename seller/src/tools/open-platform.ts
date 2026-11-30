import { apiGet, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Open platform (docs/creator/09 §3.3, §6.4; roadmap P7-1..P7-3).
 *
 * App reviews — the developer's OAuth apps: certify a realtime Crossly Carnival client
 * for `worlds:play` (describe it, run the conformance suite, submit) and
 * verify the app for `worlds:publish` / `worlds:monetize` (domain proof,
 * policies, a justification per scope). Submitting sends it to Crossly
 * review: confirm with the user before submit_* tools.
 *
 * Creator Rewards — the engagement pool's formula, its months, and this
 * creator's report.
 */
const APP = { type: 'string', format: 'uuid', description: 'Your OAuth app id.' } as const;
const RUN = { type: 'string', format: 'uuid', description: 'The conformance run id.' } as const;
const URL_ = { type: 'string', format: 'uri', description: 'An https:// URL.' } as const;
const PLATFORMS = ['web', 'ios', 'android', 'windows', 'macos', 'linux', 'godot', 'xr', 'console', 'bot', 'other'];

export const openPlatformTools: ToolDef[] = [
  {
    name: 'get_app_health',
    operation: 'getDeveloperAppHealth',
    description:
      "Your OAuth app's API health: write-request counts by status class (last 24 h and 7 d) across every seller using it, the top error codes with count, latest message, a sample route and advice, a retry-storm flag (one error repeated steadily for the last hour), the last 50 failed requests, and from Atlas (the sign-in server): how many people authorized the app, how many still do and which scopes they granted (counts, never who), plus the token endpoint's OAuth errors by code (invalid_grant, invalid_client, ...) with the latest one and advice. Messages and correlation ids appear only for requests made with your own account. Use it to find why calls fail and whether a client is retrying something that will never succeed.",
    inputSchema: { type: 'object', properties: { appId: APP }, required: ['appId'], additionalProperties: false },
    handler: (args) => {
      const { appId } = args as { appId: string };
      return apiGet(`/v1/developer/apps/${encodeURIComponent(appId)}/health`, {});
    },
  },
  {
    name: 'get_app_review',
    operation: 'getDeveloperAppReview',
    description:
      "Your OAuth app's Crossly Carnival client certification (worlds:play), app verification (worlds:publish / worlds:monetize) and the review history.",
    inputSchema: { type: 'object', properties: { appId: APP }, required: ['appId'], additionalProperties: false },
    handler: (args) => {
      const { appId } = args as { appId: string };
      return apiGet(`/v1/developer/apps/${appId}/review`, {});
    },
  },
  {
    name: 'get_app_certification',
    operation: 'getDeveloperAppCertification',
    description:
      "Your app's Crossly Carnival client certification application (null until created): status, client, evidence, the passing run and what still blocks submission.",
    inputSchema: { type: 'object', properties: { appId: APP }, required: ['appId'], additionalProperties: false },
    handler: (args) => {
      const { appId } = args as { appId: string };
      return apiGet(`/v1/developer/apps/${appId}/certification`, {});
    },
  },
  {
    name: 'get_app_verification',
    operation: 'getDeveloperAppVerification',
    description:
      "Your app's verification for worlds:publish / worlds:monetize (null until created): the DNS TXT record to add, domain proof, policies, justifications and Crossly's per-scope decisions.",
    inputSchema: { type: 'object', properties: { appId: APP }, required: ['appId'], additionalProperties: false },
    handler: (args) => {
      const { appId } = args as { appId: string };
      return apiGet(`/v1/developer/apps/${appId}/verification`, {});
    },
  },
  {
    name: 'save_app_certification',
    operation: 'updateDeveloperAppCertification',
    description:
      'Create or edit the Crossly Carnival client certification application: client name, platform, version, build/source URLs, description and evidence (a report_menu screenshot/video is required to submit). Changing the client clears its passing run.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: APP,
        clientName: { type: 'string', minLength: 2, maxLength: 80, description: 'The name players see.' },
        platform: { type: 'string', enum: PLATFORMS, description: 'Where the client runs.' },
        clientVersion: { type: 'string', description: 'e.g. 1.4.0' },
        buildUrl: URL_,
        sourceUrl: URL_,
        description: { type: 'string', maxLength: 2000, description: 'What the client is and how players use it.' },
        evidence: {
          type: 'array',
          maxItems: 12,
          description: 'Screenshots/videos of the report menu, chat and Policy UI.',
          items: {
            type: 'object',
            properties: {
              kind: {
                type: 'string',
                enum: ['report_menu', 'chat', 'policy', 'video', 'other'],
                description: 'What it shows.',
              },
              url: URL_,
              note: { type: 'string', maxLength: 500, description: 'What to look at.' },
            },
            required: ['kind', 'url'],
            additionalProperties: false,
          },
        },
      },
      required: ['appId', 'clientName', 'platform', 'clientVersion'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { appId, ...body } = args as { appId: string } & Record<string, unknown>;
      return apiPut(`/v1/developer/apps/${appId}/certification`, body);
    },
  },
  {
    name: 'submit_app_certification',
    operation: 'createDeveloperAppCertificationSubmit',
    description:
      'Send the Crossly Carnival client certification to Crossly review (needs a passing conformance run on this client version and report-menu evidence). Confirm with the user first.',
    inputSchema: { type: 'object', properties: { appId: APP }, required: ['appId'], additionalProperties: false },
    handler: (args) => {
      const { appId } = args as { appId: string };
      return apiPost(`/v1/developer/apps/${appId}/certification/submit`, {});
    },
  },
  {
    name: 'withdraw_app_certification',
    operation: 'createDeveloperAppCertificationWithdraw',
    description: 'Take the certification application out of review to edit it.',
    inputSchema: { type: 'object', properties: { appId: APP }, required: ['appId'], additionalProperties: false },
    handler: (args) => {
      const { appId } = args as { appId: string };
      return apiPost(`/v1/developer/apps/${appId}/certification/withdraw`, {});
    },
  },
  {
    name: 'list_conformance_runs',
    operation: 'listDeveloperAppConformanceRuns',
    description: "Your app's conformance runs, newest first, each with every check's verdict.",
    inputSchema: { type: 'object', properties: { appId: APP }, required: ['appId'], additionalProperties: false },
    handler: (args) => {
      const { appId } = args as { appId: string };
      return apiGet(`/v1/developer/apps/${appId}/conformance-runs`, {});
    },
  },
  {
    name: 'start_conformance_run',
    operation: 'createDeveloperAppConformanceRun',
    description:
      "Start a conformance run: returns a test experienceId only your app (signed in as you) can join, and the first instruction. A tester then plays it from the app: move, chat, report the bot's line, rejoin when kicked, and keep chat hidden when the Policy turns it off.",
    inputSchema: { type: 'object', properties: { appId: APP }, required: ['appId'], additionalProperties: false },
    handler: (args) => {
      const { appId } = args as { appId: string };
      return apiPost(`/v1/developer/apps/${appId}/conformance-runs`, {});
    },
  },
  {
    name: 'get_conformance_run',
    operation: 'getDeveloperAppConformanceRun',
    description:
      "A conformance run's current step, the instruction for the tester and every check (pass / fail / pending with the reason).",
    inputSchema: {
      type: 'object',
      properties: { appId: APP, runId: RUN },
      required: ['appId', 'runId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { appId, runId } = args as { appId: string; runId: string };
      return apiGet(`/v1/developer/apps/${appId}/conformance-runs/${runId}`, {});
    },
  },
  {
    name: 'abort_conformance_run',
    operation: 'createDeveloperAppConformanceRunAbort',
    description: 'Abort an open conformance run.',
    inputSchema: {
      type: 'object',
      properties: { appId: APP, runId: RUN },
      required: ['appId', 'runId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { appId, runId } = args as { appId: string; runId: string };
      return apiPost(`/v1/developer/apps/${appId}/conformance-runs/${runId}/abort`, {});
    },
  },
  {
    name: 'list_client_versions',
    operation: 'listDeveloperAppClientVersions',
    description:
      'Releases of your certified Crossly Carnival client, newest first, each with its automatic re-certification status (awaiting_run, running, carried, ops_review, approved, rejected, failed, superseded), the rule that decided it and the checks of its run.',
    inputSchema: { type: 'object', properties: { appId: APP }, required: ['appId'], additionalProperties: false },
    handler: (args) => {
      const { appId } = args as { appId: string };
      return apiGet(`/v1/developer/apps/${appId}/client-versions`, {});
    },
  },
  {
    name: 'register_client_version',
    operation: 'createDeveloperAppClientVersion',
    description:
      'Register a new release of your certified client and start its conformance run (join run.experienceId from the NEW build and follow its instruction). A pass on the same major version carries the certification automatically; a new major version goes to Crossly review; a failure keeps the previous certified version. Supersedes any undecided older release.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: APP,
        clientVersion: {
          type: 'string',
          description: "The release's version, e.g. 1.5.0 (letters, digits, . + -; at most 40 characters).",
        },
        buildUrl: { ...URL_, description: 'Where reviewers can get this build (an https:// URL).' },
        releaseNotes: {
          type: 'string',
          description:
            'What changed in this release, especially anything touching chat, reporting, the Policy or the realtime protocol (at most 4000 characters).',
        },
      },
      required: ['appId', 'clientVersion'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { appId, ...body } = args as { appId: string } & Record<string, unknown>;
      return apiPost(`/v1/developer/apps/${appId}/client-versions`, body);
    },
  },
  {
    name: 'get_client_version',
    operation: 'getDeveloperAppClientVersion',
    description: 'One client release: its re-certification status, rule, run and checks.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: APP,
        versionId: {
          type: 'string',
          format: 'uuid',
          description: 'The client release id (from list_client_versions).',
        },
      },
      required: ['appId', 'versionId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { appId, versionId } = args as { appId: string; versionId: string };
      return apiGet(`/v1/developer/apps/${appId}/client-versions/${versionId}`, {});
    },
  },
  {
    name: 'rerun_client_version',
    operation: 'createDeveloperAppClientVersionRun',
    description:
      'Start a new conformance run for a client release whose run failed, expired or was aborted; join the returned run from that build.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: APP,
        versionId: {
          type: 'string',
          format: 'uuid',
          description: 'The client release id (from list_client_versions).',
        },
      },
      required: ['appId', 'versionId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { appId, versionId } = args as { appId: string; versionId: string };
      return apiPost(`/v1/developer/apps/${appId}/client-versions/${versionId}/run`, {});
    },
  },
  {
    name: 'save_app_verification',
    operation: 'updateDeveloperAppVerification',
    description:
      'Create or edit the app verification for worlds:publish / worlds:monetize: your domain, the scopes with a justification each (40+ characters), privacy policy and terms URLs on that domain, a support email and an optional demo.',
    inputSchema: {
      type: 'object',
      properties: {
        appId: APP,
        domain: { type: 'string', description: 'e.g. example.com' },
        requestedScopes: {
          type: 'array',
          items: { type: 'string', enum: ['worlds:publish', 'worlds:monetize'] },
          minItems: 1,
          description: 'The scopes to verify.',
        },
        justifications: {
          type: 'object',
          additionalProperties: { type: 'string' },
          description: 'Scope → what the app does with it.',
        },
        privacyPolicyUrl: URL_,
        termsUrl: URL_,
        supportEmail: { type: 'string', format: 'email', description: 'Where players and Crossly reach you.' },
        demoUrl: URL_,
      },
      required: [
        'appId',
        'domain',
        'requestedScopes',
        'justifications',
        'privacyPolicyUrl',
        'termsUrl',
        'supportEmail',
      ],
      additionalProperties: false,
    },
    handler: (args) => {
      const { appId, ...body } = args as { appId: string } & Record<string, unknown>;
      return apiPut(`/v1/developer/apps/${appId}/verification`, body);
    },
  },
  {
    name: 'check_app_domain',
    operation: 'createDeveloperAppVerificationCheckDomain',
    description:
      "Look up the verification DNS TXT record (crossly-app-verification=<token>) on the app's domain or _crossly.<domain> now.",
    inputSchema: { type: 'object', properties: { appId: APP }, required: ['appId'], additionalProperties: false },
    handler: (args) => {
      const { appId } = args as { appId: string };
      return apiPost(`/v1/developer/apps/${appId}/verification/check-domain`, {});
    },
  },
  {
    name: 'submit_app_verification',
    operation: 'createDeveloperAppVerificationSubmit',
    description:
      'Send the app verification to Crossly review (each requested scope is decided separately). Confirm with the user first.',
    inputSchema: { type: 'object', properties: { appId: APP }, required: ['appId'], additionalProperties: false },
    handler: (args) => {
      const { appId } = args as { appId: string };
      return apiPost(`/v1/developer/apps/${appId}/verification/submit`, {});
    },
  },
  {
    name: 'withdraw_app_verification',
    operation: 'createDeveloperAppVerificationWithdraw',
    description: 'Take the app verification out of review to edit it.',
    inputSchema: { type: 'object', properties: { appId: APP }, required: ['appId'], additionalProperties: false },
    handler: (args) => {
      const { appId } = args as { appId: string };
      return apiPost(`/v1/developer/apps/${appId}/verification/withdraw`, {});
    },
  },
  {
    name: 'get_creator_rewards_formula',
    operation: 'getCreatorRewardFormula',
    description:
      "The Creator Rewards formula: the pool's share of what Crossly keeps from Crossly Carnival purchases in force (5% at launch), counting rules, anti-fraud exclusions and any change scheduled with 90 days' notice.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/creator-rewards/formula', {}),
  },
  {
    name: 'list_creator_rewards_months',
    operation: 'listCreatorRewardMonths',
    description:
      "Every calculated Creator Rewards month: Crossly's take, the funded share, the pool, what was distributed and carried, counted minutes and exclusions by reason.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/creator-rewards/months', {}),
  },
  {
    name: 'get_creator_rewards_reconciliation',
    operation: 'getPublicCreatorRewardReconciliation',
    description:
      "The public Creator Rewards reconciliation, generated from the ledger: for each posted month the pool funded from Crossly's take, carried in, distributed, paid (ledger credits), carried over, the formula version and retention/new-player weights, eligible experiences and whether every check reconciles; plus the formula in force and changes scheduled with 90 days' notice.",
    inputSchema: {
      type: 'object',
      properties: {
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 60,
          description: 'How many months to return, newest first (default 24).',
        },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { limit } = args as { limit?: number };
      return apiGet(`/v1/public/creator-rewards/reconciliation`, limit ? { limit } : {});
    },
  },
  {
    name: 'get_my_creator_rewards',
    description:
      'Your Creator Rewards: each month, each experience you own or are paid for — counted minutes and players, exclusions, its amount and your part. Optionally one month (YYYY-MM).',
    inputSchema: {
      type: 'object',
      properties: {
        month: { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$', description: 'YYYY-MM (omit for every month).' },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { month } = args as { month?: string };
      return month ? apiGet(`/v1/creator-rewards/me/${month}`, {}) : apiGet('/v1/creator-rewards/me', {});
    },
  },
];
