import { apiDelete, apiGet, apiPatch } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

export const deviceTools: ToolDef[] = [
  {
    name: 'connection_health',
    operation: 'getConnectionHealth',
    description:
      "Diagnose the seller's connected marketplace accounts: which are working, which have silently stopped, and what " +
      'to do about each. One entry per ACCOUNT rather than per platform, because a healthy slot 1 does not speak for a ' +
      'dead slot 2.\n\n' +
      'Each entry carries a `state`, an `audience`, and a written `summary` + `action`. Two rules matter when reporting ' +
      'this to a user:\n' +
      '  • `unknown` means NOT MEASURED — no sync seen, no jar stored, or a jar that could not be read. It is not ' +
      'evidence of a problem and must never be described as one.\n' +
      "  • `audience: \"crossly\"` means the finding is about OUR coverage (a platform renamed a cookie and our " +
      'expectations lag), not something the seller can fix. Do not instruct them to act on it.\n\n' +
      'Prefer the `action` text verbatim — it is already specific ("Whatnot renamed its session cookie — reconnect ' +
      'this account") and paraphrasing it loses the part that helps.',
    inputSchema: {
      type: 'object',
      properties: {
        includeUnconnected: {
          type: 'boolean',
          description:
            'Include platforms the seller has never connected. Off by default — a health check normally means the ' +
            'accounts they actually have.',
          default: false,
        },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/connection-health', { includeUnconnected: args.includeUnconnected }),
  },
  {
    name: 'list_devices',
    operation: 'listDevices',
    description:
      'List the machines paired to this account (desktop app / printer agent) and what each can do.\n\n' +
      'Capabilities are what the machine DECLARED at pairing: print, scan_watch, scan_direct, browser, cookie_jar, ' +
      'proxy_bind, scale. `scale` is only declared when a scale actually answered, never speculatively — so its ' +
      'presence means a weight can really be read from that machine.\n\n' +
      '`lastSeenAt` is a timestamp rather than an online flag, deliberately: how fresh counts as online depends on ' +
      'what you are about to do with the answer. Revoked pairings are never returned.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    handler: () => apiGet('/v1/devices'),
  },
  {
    name: 'devices_overview',
    description:
      'Everything Crossly runs on for this seller, in one read (Settings › Apps & devices):\n' +
      '  • extension: the newest release (latestVersion) and the oldest that can sign in (minVersion), whether a ' +
      'browser is talking to Crossly right now (online), each browser profile with its build and last heartbeat, and ' +
      'the cookie marketplace accounts the extension keeps signed in.\n' +
      '  • desktop: the paired computers, online or not.\n' +
      '  • phones: the seller-app sign-ins and the phones with alerts on. `appSessions: null` means the sign-ins ' +
      'could not be read right now, NOT that there are none.\n' +
      '  • print: the paired computers that can print, with their printers.\n\n' +
      'Use it to answer "is my extension working", "why did my scheduled automation not run" (an offline extension ' +
      'lets cookie sessions go stale) or "which machines can print". A profile below minVersion cannot sign in and ' +
      'must be updated from the store listing.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    handler: () => apiGet('/v1/devices/overview'),
  },
  {
    name: 'rename_device',
    operation: 'updateDevice',
    description:
      'Rename a machine paired to this account (the desktop app or a printer agent). Use list_devices for its id. ' +
      'Needs accounts:write.',
    inputSchema: {
      type: 'object',
      properties: {
        deviceId: { type: 'string', format: 'uuid', description: 'The device id, from list_devices.' },
        name: { type: 'string', minLength: 1, maxLength: 120, description: 'The new name, e.g. "Shop PC".' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['deviceId', 'name'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPatch(
        `/v1/devices/${encodeURIComponent(args.deviceId as string)}`,
        { name: args.name },
        args.idempotencyKey as string | undefined,
      ),
  },
  {
    name: 'get_device_settings',
    description:
      "A paired computer's own controls: which marketplace accounts it keeps signed in (keepWarmAccountIds; null = " +
      'every eligible connected account, [] = none), its local backup schedule (off / daily / weekly; null = ' +
      "Crossly's default) and how many backups it keeps, and its default label printer and size. Also returns what " +
      'each control may choose from: keepWarmCandidates, printers, printMedia and the defaults. Use list_devices for ' +
      'the id. Needs accounts:read.',
    inputSchema: {
      type: 'object',
      properties: {
        deviceId: { type: 'string', format: 'uuid', description: 'The device id, from list_devices.' },
      },
      required: ['deviceId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/devices/${encodeURIComponent(args.deviceId as string)}/settings`),
  },
  {
    name: 'update_device_settings',
    description:
      "Change a paired computer's controls. Send only the fields to change; null resets one to Crossly's default. " +
      'keepWarmAccountIds must come from get_device_settings keepWarmCandidates; defaultLabelPrinter from its ' +
      'printers; defaultLabelSize from its printMedia. The computer picks the change up on its next policy refresh ' +
      '(within the hour); print defaults apply to the next label queued. Needs accounts:write.',
    inputSchema: {
      type: 'object',
      properties: {
        deviceId: { type: 'string', format: 'uuid', description: 'The device id, from list_devices.' },
        keepWarmAccountIds: {
          type: ['array', 'null'],
          items: { type: 'string', format: 'uuid' },
          description: 'Accounts to keep signed in on this computer. null = every eligible account, [] = none.',
        },
        backupSchedule: {
          type: ['string', 'null'],
          enum: ['off', 'daily', 'weekly', null],
          description: "When the computer backs up. off stops the schedule; null = Crossly's default (daily).",
        },
        backupRetention: {
          type: ['integer', 'null'],
          minimum: 1,
          maximum: 90,
          description: "How many backups stay on the computer's disk. null = Crossly's default (7).",
        },
        defaultLabelPrinter: {
          type: ['string', 'null'],
          description: 'The printer labels go to when a job names none: one of the printers get_device_settings lists.',
        },
        defaultLabelSize: {
          type: ['string', 'null'],
          enum: ['4x6', 'letter', 'a4', '2x2', '1x1', '2x3.5', null],
          description: 'The label size a job that names none prints at: one of the printMedia get_device_settings lists.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['deviceId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { deviceId, idempotencyKey, ...patch } = args as Record<string, unknown>;
      return apiPatch(
        `/v1/devices/${encodeURIComponent(deviceId as string)}/settings`,
        patch,
        idempotencyKey as string | undefined,
      );
    },
  },
  {
    name: 'device_activity',
    description:
      'What a paired computer did, newest first: keep-warm visits (which platform, and whether it worked), local ' +
      'backups, and print jobs with their outcome. Use it to answer "is my shop PC keeping Grailed signed in?" or ' +
      '"did the label print?". Needs accounts:read.',
    inputSchema: {
      type: 'object',
      properties: {
        deviceId: { type: 'string', format: 'uuid', description: 'The device id, from list_devices.' },
        kind: {
          type: 'string',
          enum: ['keep_warm', 'backup', 'print'],
          description: 'Only this kind of activity. Omit for all.',
        },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Most rows to return (default 50).' },
      },
      required: ['deviceId'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet(`/v1/devices/${encodeURIComponent(args.deviceId as string)}/activity`, {
        kind: args.kind,
        limit: args.limit,
      }),
  },
  {
    name: 'unpair_device',
    operation: 'deleteDevice',
    description:
      'Unpair a machine from this account. Its access ends immediately and any waiting print job is cancelled; the ' +
      'machine stops working until someone pairs it again from Settings. Confirm with the user first. Needs ' +
      'accounts:write.',
    inputSchema: {
      type: 'object',
      properties: {
        deviceId: { type: 'string', format: 'uuid', description: 'The device id, from list_devices.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['deviceId'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiDelete(`/v1/devices/${encodeURIComponent(args.deviceId as string)}`, args.idempotencyKey as string | undefined),
  },
];
