import { apiDelete, apiGet, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Staff and jobs in Crossly World (spec WD5): post jobs at your showrooms, stalls and conventions, decide
 * applicants, see your seats and employer reputation; the public Job Board and your own seats; and the AI
 * attendant, which answers visitors with YOUR OWN AI key (BYOK). Checking in to a seat is done by being in the
 * place in the world, so no tool does it. The test chat spends YOUR OWN AI key (one answer per call).
 */
const id = (args: Record<string, unknown>, key = 'id'): string => {
  const v = args?.[key];
  if (typeof v !== 'string' || !v) throw new Error(`${key} is required`);
  return encodeURIComponent(v);
};
const ID_PROP = { id: { type: 'string', description: 'The id.' } };

export const worldStaffTools: ToolDef[] = [
  {
    name: 'list_world_job_postings',
    operation: 'listWorldStaffPostings',
    description: 'Your job postings in Crossly World (showrooms, stalls, conventions) with their upcoming shifts, pay, rules and status.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/world/staff/postings', {}),
  },
  {
    name: 'create_world_job_posting',
    operation: 'createWorldStaffPosting',
    description:
      'Post a job in Crossly World. `posting` is the full draft: targetKind (showroom|stall|convention) + targetId, role, title, visibility ' +
      '(public = on the Job Board; private = your Settings team only), pay {rail: cash|cbx|bucks, basis: hour|shift|commission, cents or bps}, ' +
      'timezone, recurrence {freq: none|weekly, days (0=Sunday), until (YYYY-MM-DD) or count}, startsAt/endsAt of the first shift, maxStaff, and optional whitelist, blacklist, ' +
      'minWorkerRep (tenths of a star), requiredBadges, autoApprove, breaks, checkIn, noShow, notes. Pay is charged when each seat settles.',
    inputSchema: { type: 'object', properties: { posting: { type: 'object', description: 'The full job posting draft (fields listed in this tool description); pay cents are CENTS, commission is bps.' } }, required: ['posting'], additionalProperties: false },
    handler: (args) => apiPost('/v1/world/staff/postings', args?.posting),
  },
  {
    name: 'get_world_job_posting',
    operation: 'getWorldStaffPosting',
    description: 'One of your job postings with its shifts.',
    inputSchema: { type: 'object', properties: ID_PROP, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/world/staff/postings/${id(args)}`, {}),
  },
  {
    name: 'update_world_job_posting',
    operation: 'updateWorldStaffPosting',
    description: 'Replace one of your job postings (the full draft, as create_world_job_posting). Future unstaffed shifts are re-made.',
    inputSchema: { type: 'object', properties: { ...ID_PROP, posting: { type: 'object', description: 'The full replacement draft, same shape as create_world_job_posting (pay cents in CENTS).' } }, required: ['id', 'posting'], additionalProperties: false },
    handler: (args) => apiPut(`/v1/world/staff/postings/${id(args)}`, args?.posting),
  },
  {
    name: 'set_world_job_posting_status',
    operation: 'createWorldStaffPostingStatus',
    description: 'Open, pause or close one of your job postings. Closing cancels its future unstaffed shifts.',
    inputSchema: {
      type: 'object',
      properties: { ...ID_PROP, status: { type: 'string', enum: ['open', 'paused', 'closed'], description: 'open = taking applicants and on the board; paused = hidden, nothing cancelled; closed = ended, future unstaffed shifts cancelled.' } },
      required: ['id', 'status'],
      additionalProperties: false,
    },
    handler: (args) => apiPost(`/v1/world/staff/postings/${id(args)}/status`, { status: args?.status }),
  },
  {
    name: 'list_world_job_applicants',
    operation: 'listWorldStaffApplicants',
    description: 'Who applied to your job postings (optionally one posting), with each applicant\'s worker reputation.',
    inputSchema: { type: 'object', properties: { postingId: { type: 'string', description: 'Only applicants to this job posting id (from list_world_job_postings); omit for all.' } }, additionalProperties: false },
    handler: (args) => apiGet('/v1/world/staff/applicants', args?.postingId ? { postingId: args.postingId } : {}),
  },
  {
    name: 'decide_world_job_application',
    operation: 'createWorldStaffApplicationDecide',
    description: 'Accept or decline an application to one of your job postings.',
    inputSchema: {
      type: 'object',
      properties: { ...ID_PROP, decision: { type: 'string', enum: ['accept', 'decline'], description: 'accept = put the applicant on the seat; decline = turn the application down.' } },
      required: ['id', 'decision'],
      additionalProperties: false,
    },
    handler: (args) => apiPost(`/v1/world/staff/applications/${id(args)}/decide`, { decision: args?.decision }),
  },
  {
    name: 'list_world_staff_shifts',
    operation: 'listWorldStaffShifts',
    description: 'Your scheduled seats in Crossly World and who is on them.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/world/staff/shifts', {}),
  },
  {
    name: 'remove_world_staff_worker',
    operation: 'deleteWorldStaffAssignment',
    description: 'Take a worker off a seat that has not started (by the assignment id).',
    inputSchema: { type: 'object', properties: ID_PROP, required: ['id'], additionalProperties: false },
    handler: (args) => apiDelete(`/v1/world/staff/assignments/${id(args)}`),
  },
  {
    name: 'rate_world_worker',
    operation: 'createWorldStaffAssignmentRateWorker',
    description: 'Rate the worker of one of your seats, 1 to 5 for reliability, skill and conduct, with an optional comment.',
    inputSchema: {
      type: 'object',
      properties: {
        ...ID_PROP,
        reliability: { type: 'integer', minimum: 1, maximum: 5, description: 'Stars, 1 to 5: showed up and stayed for the shift.' },
        skill: { type: 'integer', minimum: 1, maximum: 5, description: 'Stars, 1 to 5: how well they did the role.' },
        conduct: { type: 'integer', minimum: 1, maximum: 5, description: 'Stars, 1 to 5: how they treated visitors and the team.' },
        comment: { type: 'string', description: 'Optional words with the rating (up to 500 characters).' },
      },
      required: ['id', 'reliability', 'skill', 'conduct'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(`/v1/world/staff/assignments/${id(args)}/rate-worker`, {
        reliability: args?.reliability,
        skill: args?.skill,
        conduct: args?.conduct,
        comment: args?.comment ?? null,
      }),
  },
  {
    name: 'get_world_employer_reputation',
    operation: 'getWorldStaffReputation',
    description: 'Your employer reputation: rated by the people who worked your public jobs (paid on time, accurate, conduct).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/world/staff/reputation', {}),
  },
  {
    name: 'search_world_job_board',
    operation: 'listWorldJobBoard',
    description: 'The public Job Board of Crossly World: filter by role, rail (cash|cbx|bucks), basis (hour|shift|commission), place, minPayCents, minEmployerRep (tenths), after/before, q; sort soonest|pay|employer.',
    inputSchema: {
      type: 'object',
      properties: {
        role: { type: 'string', description: 'Only this role: floor, greeter, stock, cashier, host, stylist, appraiser or security.' },
        rail: { type: 'string', enum: ['cash', 'cbx', 'bucks'], description: 'Only jobs paying on this rail: cash (real money to your payout account), cbx (CBX credit) or bucks (Crossly Bucks).' },
        basis: { type: 'string', enum: ['hour', 'shift', 'commission'], description: 'Only jobs paid this way: hour = per hour worked, shift = a flat amount per shift, commission = a share of the sales you make.' },
        place: { type: 'string', enum: ['showroom', 'stall', 'convention'], description: 'Only jobs at this kind of place: a showroom, a street stall or a convention booth.' },
        minPayCents: { type: 'integer', minimum: 0, maximum: 100000, description: 'Lowest pay in CENTS (per hour or per shift, as the job is paid); commission-only jobs drop out when set.' },
        minEmployerRep: { type: 'integer', minimum: 0, maximum: 50, description: 'Lowest employer reputation, in tenths of a star (45 = 4.5 stars).' },
        after: { type: 'string', description: 'Only shifts starting after this ISO 8601 date-time.' },
        before: { type: 'string', description: 'Only shifts starting before this ISO 8601 date-time.' },
        q: { type: 'string', maxLength: 80, description: 'Free-text search over job titles and places.' },
        sort: { type: 'string', enum: ['soonest', 'pay', 'employer'], description: 'soonest = next shift first (default); pay = highest pay first; employer = best-rated employer first.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'How many jobs to return, 1 to 100.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/world/jobs/board', args ?? {}),
  },
  {
    name: 'get_my_world_work',
    operation: 'getWorldWorkMine',
    description: 'Where you work in Crossly World: your seats, your applications and the open jobs of the teams you are on.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/world/work/mine', {}),
  },
  {
    name: 'apply_world_job',
    operation: 'createWorldWorkPostingApply',
    description: 'Apply for a job on the Job Board (or a team job). Some postings auto-approve.',
    inputSchema: { type: 'object', properties: { ...ID_PROP, note: { type: 'string', maxLength: 500, description: 'Optional note to the employer with your application (up to 500 characters).' } }, required: ['id'], additionalProperties: false },
    handler: (args) => apiPost(`/v1/world/work/postings/${id(args)}/apply`, { note: args?.note ?? null }),
  },
  {
    name: 'rate_world_employer',
    operation: 'createWorldWorkAssignmentRateEmployer',
    description: 'Rate the employer of a public-job shift you worked, 1 to 5 for paid on time, job as described and conduct, with an optional comment. Team-only shifts are not rated.',
    inputSchema: {
      type: 'object',
      properties: {
        ...ID_PROP,
        paidOnTime: { type: 'integer', minimum: 1, maximum: 5, description: 'Stars, 1 to 5: you were paid when the seat settled.' },
        accurate: { type: 'integer', minimum: 1, maximum: 5, description: 'Stars, 1 to 5: the job was as the posting described it.' },
        conduct: { type: 'integer', minimum: 1, maximum: 5, description: 'Stars, 1 to 5: how the employer treated you.' },
        comment: { type: 'string', description: 'Optional words with the rating (up to 500 characters).' },
      },
      required: ['id', 'paidOnTime', 'accurate', 'conduct'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(`/v1/world/work/assignments/${id(args)}/rate-employer`, {
        paidOnTime: args?.paidOnTime,
        accurate: args?.accurate,
        conduct: args?.conduct,
        comment: args?.comment ?? null,
      }),
  },
  {
    name: 'get_my_world_earnings',
    operation: 'getWorldWorkEarning',
    description: 'What your Crossly World shifts paid, by rail (cash, CBX, Bucks): paid, pending and held until payout setup.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/world/work/earnings', {}),
  },
  {
    name: 'get_world_attendant',
    operation: 'getWorldAttendant',
    description: 'Your AI attendant in Crossly World (appearance, personality, knowledge, languages, showrooms and hours, allowed actions) and whether your own AI key is connected (it is BYOK).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/world/attendant', {}),
  },
  {
    name: 'put_world_attendant',
    operation: 'updateWorldAttendant',
    description: 'Create or replace your AI attendant (the full draft from get_world_attendant). Switching the BYOK brain on needs your AI key in Settings > Integrations.',
    inputSchema: { type: 'object', properties: { attendant: { type: 'object', description: 'The full attendant draft (the shape get_world_attendant returns): appearance, personality, knowledge, languages, showrooms and hours, allowed actions.' } }, required: ['attendant'], additionalProperties: false },
    handler: (args) => apiPut('/v1/world/attendant', args?.attendant),
  },
  {
    name: 'get_world_attendant_usage',
    operation: 'listWorldAttendantUsage',
    description: 'Your AI attendant\'s usage log: each answer, offer, hold or hand-off, with the tokens spent on your key.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/world/attendant/usage', {}),
  },
  {
    name: 'test_world_attendant',
    operation: 'createWorldAttendantTestChat',
    description: 'Ask your AI attendant one test question and get its answer. It runs on YOUR OWN AI key (BYOK; 409 ai_key_required without one). sceneId picks which showroom it answers for.',
    inputSchema: {
      type: 'object',
      properties: { message: { type: 'string', minLength: 1, description: 'The visitor question to put to your attendant.' }, sceneId: { type: 'string', description: 'A showroom id (optional).' } },
      required: ['message'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/world/attendant/test-chat', { message: args?.message, sceneId: args?.sceneId ?? null }),
  },
  {
    name: 'list_world_job_places',
    operation: 'listWorldStaffPlaces',
    description: 'The showrooms, stalls and conventions you can post a Crossly World job at, and which pay rails (cash, CBX, Bucks) are live.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/world/staff/places', {}),
  },
  {
    name: 'list_world_staff_people',
    operation: 'listWorldStaffPeople',
    description: 'Everyone working for you in Crossly World: your Settings team and public workers, with their seats.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/world/staff/people', {}),
  },
];
