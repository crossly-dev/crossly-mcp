import { apiDelete, apiGet, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

// Event policies are detection rules now (DE plan §0.1): these tools stay one release as aliases of the deprecated
// routes and are removed with them (migration 1469). Each description names its detected-events successor.

const EVENTS = [
  'sale',
  'listing_ended',
  'offer',
  'order_cancelled',
  'label_ready',
  'shipped',
  'delivered',
  'refunded',
  'return_opened',
  'payout_sent',
  'message',
];
const OWNERSHIPS = ['crossly', 'imported', 'app_managed', 'other_tool', 'untracked'];
const ACTIONS = [
  'ignore',
  'notify',
  'review',
  'record',
  'record_and_delist',
  'import_and_record',
  'mark_ended',
  'mark_ended_and_delist',
  'import',
  'apply',
  'apply_and_restock',
];

const EVENT_DESC =
  'The detected event: sale; listing_ended (delisted / ended / sold elsewhere); offer (received or updated); ' +
  'order_cancelled; label_ready; shipped; delivered; refunded; return_opened; payout_sent; message.';
const OWNERSHIP_DESC =
  'Who manages the item: crossly (created in Crossly), imported (imported into Crossly), app_managed (another ' +
  "connected app manages it), other_tool (a tool Crossly doesn't recognise manages it), untracked (not in Crossly).";
const ACTION_DESC =
  'What Crossly does: ignore (nothing); notify (tell the seller only); review (a card the seller confirms); record ' +
  '(write it into Crossly, no other platforms touched); record_and_delist (record, then delist the item everywhere ' +
  'else Crossly controls); import_and_record (untracked sale: import the item, then record and delist); mark_ended ' +
  '(mark that platform listing ended); mark_ended_and_delist (also delist it elsewhere); import (untracked ended ' +
  'listing: import it as ended); apply (apply the order event to the order); apply_and_restock (cancel and restore ' +
  'stock). Only the actions list_event_policies shows as allowed for the cell are accepted.';

export const eventPoliciesTools: ToolDef[] = [
  {
    name: 'list_event_policies',
    operation: 'getEventPolicy',
    description:
      'DEPRECATED: use get_detected_events_overview (what happens today in each situation) and list_detection_situations. ' +
      'Show what Crossly does with each detected marketplace event (sale, listing_ended, offer, order_cancelled, ' +
      'label_ready, shipped, delivered, refunded, return_opened, payout_sent, message) for each kind of item: ' +
      'crossly (published by Crossly), imported, app_managed (another app manages it), other_tool (a tool Crossly ' +
      "doesn't know manages it), untracked (not in Crossly). Each cell has the allowed actions and the effective " +
      'one with where it comes from (app > platform > global > default). Pass platform or appId to see the matrix ' +
      "as that platform's or app's items see it. Also returns the rules (with ids for reset_event_policy), " +
      'platforms and connected apps.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: { type: 'string', description: 'Platform id, e.g. ebay, poshmark.' },
        appId: { type: 'string', description: 'OAuth app id (from the apps list).' },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/event-policies', {
        ...(args.platform ? { platform: args.platform } : {}),
        ...(args.appId ? { appId: args.appId } : {}),
      }),
  },
  {
    name: 'set_event_policy',
    operation: 'updateEventPolicyRule',
    description:
      "DEPRECATED: use update_detection_rule with id default:<key> and a choice card's body from list_detection_situations. " +
      'Set what Crossly does with one kind of detected event for one kind of item. scope global (no scopeValue), ' +
      'platform (scopeValue = platform id) or app (scopeValue = OAuth app id; app_managed items only). The action ' +
      "must be one list_event_policies shows as allowed for that cell, e.g. a sale of an untracked item: 'notify' " +
      "(tell me only), 'record' (record the sale), 'record_and_delist' (record and delist it everywhere else) or " +
      "'import_and_record'. Replaces the existing rule for the same cell and scope.",
    inputSchema: {
      type: 'object',
      properties: {
        scope: { type: 'string', enum: ['global', 'platform', 'app'], description: 'Where the rule applies: global = every platform; platform = one platform (scopeValue = platform id); app = items one OAuth app manages (scopeValue = app id; app_managed only). Most specific wins: app > platform > global > default.' },
        scopeValue: { type: 'string', description: 'Platform id or app id; omit for global.' },
        event: { type: 'string', enum: EVENTS, description: EVENT_DESC },
        ownership: { type: 'string', enum: OWNERSHIPS, description: OWNERSHIP_DESC },
        action: { type: 'string', enum: ACTIONS, description: ACTION_DESC },
      },
      required: ['scope', 'event', 'ownership', 'action'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPut('/v1/event-policies/rules', {
        scope: args.scope,
        scopeValue: (args.scopeValue as string | undefined) ?? null,
        event: args.event,
        ownership: args.ownership,
        action: args.action,
      }),
  },
  {
    name: 'reset_event_policy',
    operation: 'deleteEventPolicyRule',
    description:
      'DEPRECATED: use reset_default_detection_rules with the situation key. ' +
      'Delete one event-policy rule (id from list_event_policies rules) so its cell falls back to the next scope: ' +
      'platform → global → the built-in default.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Rule UUID from list_event_policies.' } },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiDelete(`/v1/event-policies/rules/${encodeURIComponent(args.id as string)}`),
  },
  {
    name: 'list_event_decisions',
    operation: 'listEventPolicyDecisions',
    description:
      'DEPRECATED: use list_detected_events (statuses=asked for what waits on the seller; older rows carry legacy: true). ' +
      'The event-policy decision log, newest first: for each detected event, what the rule or default asked for, ' +
      'what Crossly did, which rule decided it, and the outcome (done / skipped / failed / review). Answers "why ' +
      'did Crossly do that". Filter by event, ownership or platform; page with cursor (pagination.nextCursor).',
    inputSchema: {
      type: 'object',
      properties: {
        event: { type: 'string', enum: EVENTS, description: EVENT_DESC },
        ownership: { type: 'string', enum: OWNERSHIPS, description: OWNERSHIP_DESC },
        platform: { type: 'string', description: 'Only decisions on this platform id, e.g. ebay.' },
        cursor: { type: 'string', description: 'pagination.nextCursor from the previous page.' },
        outcome: {
          type: 'string',
          enum: ['done', 'skipped', 'failed', 'review'],
          description:
            'Only this outcome: done (carried out), skipped (nothing to do), failed (an error; see detail), review ' +
            '(still waiting for the seller to confirm with confirm_event_decision).',
        },
        limit: { type: 'number', description: '1-100, default 25.' },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/event-policies/decisions', {
        ...(args.event ? { event: args.event } : {}),
        ...(args.ownership ? { ownership: args.ownership } : {}),
        ...(args.platform ? { platform: args.platform } : {}),
        ...(args.outcome ? { outcome: args.outcome } : {}),
        ...(args.cursor ? { cursor: args.cursor } : {}),
        ...(args.limit !== undefined ? { limit: args.limit } : {}),
      }),
  },
  {
    name: 'confirm_event_decision',
    operation: 'createEventPolicyDecisionConfirm',
    description:
      'DEPRECATED: use confirm_detected_event (it takes this same id; list_detected_events shows these rows). ' +
      'Confirm a review decision (one list_event_decisions shows with canConfirm true: a sale or ended listing from a ' +
      "webhook, order poller or app that the seller's policy sent to review). The event runs again as confirmed, so " +
      'a review rule runs the strongest allowed action (e.g. record the sale and delist it elsewhere). Returns the ' +
      'decision itself (detail.confirmedAction says what ran). Each decision confirms once; email review decisions ' +
      'are confirmed on their review card instead.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Decision UUID from list_event_decisions.' } },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiPost(`/v1/event-policies/decisions/${encodeURIComponent(args.id as string)}/confirm`, {}),
  },
];
