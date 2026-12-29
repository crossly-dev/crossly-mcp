/**
 * Conformance of the views' hand-written MCP Apps client (views/src/client.ts) with the SDK it replaces.
 *
 * Every BUILT view document (generated/view-bundle.ts, what `resources/read` serves) is loaded into an iframe and
 * driven by the SDK's own host side, `AppBridge` + `PostMessageTransport` from @modelcontextprotocol/ext-apps, the way
 * a real host does it: the bridge is connected before the document loads, then the view must complete the
 * `ui/initialize` handshake (the SDK validates the request against its schemas), take the tool input and result,
 * draw them, report its size, follow a host-context change, proxy a Refresh as `tools/call`, and answer `ping`,
 * an unknown request and `ui/resource-teardown`. If the client sent a wrong method name, param shape or protocol
 * version, the bridge would reject the handshake and `oninitialized` would never fire.
 *
 * The second half drives the views' ACTIONS the same way: the host side registers `tools/call`, `ui/message` and
 * `ui/update-model-context` handlers, the test clicks through the view, and what the host received is compared
 * exactly: the tool name and arguments of every write (with its `idempotencyKey`), that nothing is sent before
 * Confirm or after Cancel, that a failed call shows a plain sentence and never the error's text, and that a host
 * which does not declare a capability gets no control that needs it.
 *
 * The DOM is jsdom, so this proves the protocol and the rendering logic, not layout: jsdom lays nothing out (a
 * reported height is 0) and has no ResizeObserver. How a view looks inside Claude or ChatGPT is not checked here.
 */
import { AppBridge, PostMessageTransport } from '@modelcontextprotocol/ext-apps/app-bridge';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { VIEW_SPEC_VERSION } from '../generated/view-bundle.js';
import { type ToolView, VIEW_NAMES } from '../view-meta.js';
import { viewHtml } from '../views.js';

interface Case {
  /** The tool the host says this view belongs to (`hostContext.toolInfo`). */
  tool: string;
  args: Record<string, unknown>;
  data: unknown;
  /** Text the drawn view must hold. */
  shows: string[];
  /** What a Refresh (`tools/call`) answers, and text the view must hold after it. */
  refreshed: unknown;
  showsAfterRefresh: string[];
}

const CASES: Record<ToolView, Case> = {
  orders: {
    tool: 'list_orders',
    args: { status: 'needs_fulfillment' },
    data: {
      data: [
        {
          status: 'needs_fulfillment',
          platform: 'ebay',
          orderNumber: 'A-1001',
          sku: 'SKU-42',
          salePrice: '24.00',
          buyerUsername: 'pat',
        },
      ],
    },
    shows: ['SKU-42', 'eBay', 'Buyer pat', 'Order A-1001', 'Needs shipping', '$24.00', '1 order to ship'],
    refreshed: {
      data: [{ status: 'shipped', platform: 'mercari', orderNumber: 'B-2002', sku: 'SKU-77', salePrice: 5 }],
    },
    showsAfterRefresh: ['SKU-77', 'Mercari', 'Order B-2002'],
  },
  listings: {
    tool: 'list_listings',
    args: { status: 'active' },
    data: { data: [{ id: 'l1', title: 'Vintage Levi 501', price: '48.00', status: 'active', brand: 'Levi' }] },
    shows: ['Vintage Levi 501', '$48.00', 'Active', '1 listing shown'],
    refreshed: { data: [{ id: 'l2', title: 'Wool overshirt', price: '60.00', status: 'paused' }] },
    showsAfterRefresh: ['Wool overshirt', 'Paused'],
  },
  sales: {
    tool: 'get_analytics_summary',
    args: { days: 30 },
    data: { days: 30, sales: 12, revenue: 345.5, fees: 40.25, netProfitCents: 20000 },
    shows: ['Last 30 days', '$345.50', '$40.25', 'Net profit', '$200.00'],
    refreshed: { days: 30, sales: 13, revenue: 400, fees: 41, netProfitCents: 25000 },
    showsAfterRefresh: ['$400.00', '$250.00'],
  },
  today: {
    tool: 'get_analytics_today',
    args: {},
    data: {
      checklist: { ordersToShip: 3, unreadMessages: 0, listingsStaleEnoughToRelist: 2, draftsWaiting: 0 },
      streak: { current: 4, longest: 9 },
      activitySparkline: [0, 1, 2, 3, 0, 0, 5, 1, 1, 0, 2, 2, 3, 4],
    },
    shows: ['Orders to ship', 'Inbox read', '4 days', '9 days', '2 of 4 need attention'],
    refreshed: {
      checklist: { ordersToShip: 0, unreadMessages: 0, listingsStaleEnoughToRelist: 0, draftsWaiting: 0 },
      streak: { current: 5, longest: 9 },
    },
    showsAfterRefresh: ['Nothing to ship', 'All clear', '5 days'],
  },
};

type FrameWindow = Window & { MessageEvent: typeof MessageEvent };

/**
 * jsdom's `postMessage` delivers the data but leaves `event.source` null. A browser sets it to the window that
 * posted, and both ends rely on it (the SDK's transport and the views' client each ignore a message that does not
 * come from the other window), so the two windows get a `postMessage` that does what a browser does.
 */
function deliverLikeABrowser(to: FrameWindow, from: FrameWindow): void {
  to.postMessage = ((data: unknown) => {
    const copy = structuredClone(data);
    setTimeout(() => to.dispatchEvent(new to.MessageEvent('message', { data: copy, source: from, origin: 'null' })), 0);
  }) as typeof to.postMessage;
}

async function until(what: string, test: () => boolean): Promise<void> {
  const end = Date.now() + 5_000;
  while (!test()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

const toolResult = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data) }] });

let dom: JSDOM | undefined;

beforeEach(() => {
  // The SDK logs every message it sends and parses.
  for (const level of ['debug', 'log', 'info'] as const) vi.spyOn(console, level).mockImplementation(() => {});
});

afterEach(() => {
  dom?.window.close();
  dom = undefined;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("each built view, driven by the SDK's host side (AppBridge + PostMessageTransport)", () => {
  it('covers every view', () => {
    expect(Object.keys(CASES)).toEqual([...VIEW_NAMES]);
  });

  it.each(VIEW_NAMES.map((view) => [view] as const))(
    '%s: handshake, input, result, size, refresh, teardown',
    async (view) => {
      const c = CASES[view];
      dom = new JSDOM('<!doctype html><html><body><iframe></iframe></body></html>', {
        runScripts: 'dangerously',
        pretendToBeVisual: true,
        url: 'https://host.example/',
      });
      const hostWindow = dom.window as unknown as FrameWindow;
      const frame = hostWindow.document.querySelector('iframe')!;
      const viewWindow = frame.contentWindow as unknown as FrameWindow;
      deliverLikeABrowser(hostWindow, viewWindow);
      deliverLikeABrowser(viewWindow, hostWindow);
      // The SDK's PostMessageTransport listens on the global `window`: the host page.
      vi.stubGlobal('window', hostWindow);

      const toolInfo = { tool: { name: c.tool, inputSchema: { type: 'object' as const } } };
      const bridge = new AppBridge(
        null,
        { name: 'conformance-host', version: '1.0.0' },
        { serverTools: {} },
        { hostContext: { theme: 'dark', locale: 'en-US', timeZone: 'UTC', toolInfo } },
      );
      let initialized = false;
      const sizes: { width?: number; height?: number }[] = [];
      const calls: unknown[] = [];
      bridge.oninitialized = () => {
        initialized = true;
      };
      bridge.onsizechange = (params) => {
        sizes.push(params);
      };
      bridge.oncalltool = async (params) => {
        calls.push(params);
        return toolResult(c.refreshed);
      };

      // A real host connects the bridge BEFORE the view document loads.
      await bridge.connect(new PostMessageTransport(viewWindow, viewWindow));
      const doc = frame.contentDocument!;
      doc.open();
      doc.write(viewHtml(view));
      doc.close();
      expect(frame.contentWindow).toBe(viewWindow);

      // ui/initialize → result → ui/notifications/initialized. The bridge validated the request to get here.
      await until('oninitialized', () => initialized);
      expect(bridge.getAppVersion()).toEqual({
        name: `Crossly ${view[0]!.toUpperCase()}${view.slice(1)}`,
        version: '1.0.0',
      });
      expect(bridge.getAppCapabilities()).toEqual({});
      expect(doc.documentElement.getAttribute('data-theme')).toBe('dark');

      // ui/notifications/tool-input, then ui/notifications/tool-result: the view draws the data.
      const shown = () => doc.getElementById('app')!.textContent ?? '';
      expect(shown()).toContain('Loading');
      await bridge.sendToolInput({ arguments: c.args });
      await bridge.sendToolResult(toolResult(c.data));
      await until(`"${c.shows[0]}" on the page`, () => shown().includes(c.shows[0]!));
      for (const text of c.shows) expect(shown(), text).toContain(text);

      // ui/notifications/size-changed, with the numbers the SDK's host handler expects.
      await until('a size report', () => sizes.length > 0);
      expect(typeof sizes[0]!.width).toBe('number');
      expect(typeof sizes[0]!.height).toBe('number');

      // ui/notifications/host-context-changed: only the changed field travels, and the view follows it.
      bridge.setHostContext({ theme: 'light', locale: 'en-US', timeZone: 'UTC', toolInfo });
      await until('the light theme', () => doc.documentElement.getAttribute('data-theme') === 'light');

      // Refresh: the view asks the host for tools/call with the same tool and the arguments it was given.
      const refresh = doc.querySelector<HTMLButtonElement>('button.refresh')!;
      expect(refresh.hidden).toBe(false);
      refresh.click();
      await until(`"${c.showsAfterRefresh[0]}" after Refresh`, () => shown().includes(c.showsAfterRefresh[0]!));
      for (const text of c.showsAfterRefresh) expect(shown(), text).toContain(text);
      expect(calls).toEqual([{ name: c.tool, arguments: c.args }]);

      // Requests from the host are always answered: ping and teardown with a result, anything else with an error.
      await expect(bridge.request({ method: 'ping' })).resolves.toEqual({});
      await expect(bridge.listTools({})).rejects.toThrow(/Method not found/);
      await expect(bridge.teardownResource({})).resolves.toEqual({});
      await bridge.close();
    },
  );

  it('a view ignores a message that does not come from its parent window', async () => {
    dom = new JSDOM('<!doctype html><html><body><iframe></iframe></body></html>', {
      runScripts: 'dangerously',
      pretendToBeVisual: true,
      url: 'https://host.example/',
    });
    const hostWindow = dom.window as unknown as FrameWindow;
    const frame = hostWindow.document.querySelector('iframe')!;
    const viewWindow = frame.contentWindow as unknown as FrameWindow;
    const fromView: { id?: number; method?: string; params?: { protocolVersion?: string } }[] = [];
    hostWindow.postMessage = ((data: (typeof fromView)[number]) => {
      fromView.push(structuredClone(data));
    }) as typeof hostWindow.postMessage;
    const doc = frame.contentDocument!;
    doc.open();
    doc.write(viewHtml('orders'));
    doc.close();

    // The first thing a view says, in the SDK's words.
    expect(fromView).toHaveLength(1);
    expect(fromView[0]).toMatchObject({
      jsonrpc: '2.0',
      id: 0,
      method: 'ui/initialize',
      params: {
        appCapabilities: {},
        appInfo: { name: 'Crossly Orders', version: '1.0.0' },
        protocolVersion: VIEW_SPEC_VERSION,
      },
    });

    const send = (source: unknown, data: unknown) =>
      viewWindow.dispatchEvent(
        new viewWindow.MessageEvent('message', { data, source: source as MessageEventSource, origin: 'null' }),
      );
    const init = {
      jsonrpc: '2.0',
      id: 0,
      result: {
        protocolVersion: VIEW_SPEC_VERSION,
        hostInfo: { name: 'h', version: '1' },
        hostCapabilities: {},
        hostContext: {},
      },
    };
    // From the view's own window (any script or frame that is not the host): nothing happens.
    send(viewWindow, init);
    send(null, init);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fromView).toHaveLength(1);
    // From the parent: the handshake completes.
    send(hostWindow, init);
    await until('ui/notifications/initialized', () =>
      fromView.some((m) => m.method === 'ui/notifications/initialized'),
    );
    // And a result from elsewhere is still not drawn.
    send(viewWindow, {
      jsonrpc: '2.0',
      method: 'ui/notifications/tool-result',
      params: toolResult({ data: [{ sku: 'EVIL-1' }] }),
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(doc.getElementById('app')!.textContent).not.toContain('EVIL-1');
    send(hostWindow, {
      jsonrpc: '2.0',
      method: 'ui/notifications/tool-result',
      params: toolResult({ data: [{ sku: 'GOOD-1' }] }),
    });
    expect(doc.getElementById('app')!.textContent).toContain('GOOD-1');
  });
});

// ── actions ──────────────────────────────────────────────────────────────────────────────────────────────────────

type Capabilities = NonNullable<ConstructorParameters<typeof AppBridge>[2]>;
type Call = { name: string; arguments?: Record<string, unknown> };

/** Everything a host can allow a view. */
const FULL: Capabilities = { serverTools: {}, message: { text: {} }, updateModelContext: { text: {} } };
/** What a failed tool call carries; none of it may reach the page. */
const RAW_ERROR = 'duplicate key value violates unique constraint "orders_pkey" (23505)';
const failure = () => ({ isError: true, content: [{ type: 'text' as const, text: RAW_ERROR }] });
const KEY = /^view-[0-9a-f]{32}$/;
const FAILED = 'That could not be done. Try again, or ask the assistant.';

interface Mounted {
  doc: Document;
  /** Every `tools/call` the host received, in order. */
  calls: Call[];
  /** The text of every `ui/message`. */
  messages: string[];
  /** The text of every `ui/update-model-context`. */
  contexts: string[];
  shown(): string;
  /** The button with exactly this label, if the view drew one. */
  button(label: string): HTMLButtonElement | undefined;
  /** Clicks it; fails the test when the view drew no such button. */
  press(label: string): void;
  close(): Promise<void>;
}

/**
 * One view inside an AppBridge host that declares `capabilities`, with its tool input and result delivered.
 * `answer` is the server: what each `tools/call` returns (JSON, or `failure()`).
 */
async function mount(
  view: ToolView,
  opts: {
    /** The tool the host names in `hostContext.toolInfo`; null for a host that names none. */
    tool: string | null;
    args: Record<string, unknown>;
    data: unknown;
    capabilities: Capabilities;
    answer?: (call: Call) => unknown;
  },
): Promise<Mounted> {
  dom?.window.close();
  dom = new JSDOM('<!doctype html><html><body><iframe></iframe></body></html>', {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'https://host.example/',
  });
  const hostWindow = dom.window as unknown as FrameWindow;
  const frame = hostWindow.document.querySelector('iframe')!;
  const viewWindow = frame.contentWindow as unknown as FrameWindow;
  deliverLikeABrowser(hostWindow, viewWindow);
  deliverLikeABrowser(viewWindow, hostWindow);
  vi.stubGlobal('window', hostWindow);

  const toolInfo = opts.tool ? { tool: { name: opts.tool, inputSchema: { type: 'object' as const } } } : undefined;
  const bridge = new AppBridge(null, { name: 'conformance-host', version: '1.0.0' }, opts.capabilities, {
    hostContext: { theme: 'light', locale: 'en-US', timeZone: 'UTC', ...(toolInfo ? { toolInfo } : {}) },
  });
  const calls: Call[] = [];
  const messages: string[] = [];
  const contexts: string[] = [];
  const textOf = (content: unknown): string =>
    (content as { type: string; text?: string }[]).map((block) => block.text ?? '').join('');
  let initialized = false;
  bridge.oninitialized = () => {
    initialized = true;
  };
  bridge.oncalltool = async (params) => {
    const call: Call = { name: params.name, arguments: params.arguments };
    calls.push(call);
    const answered = await opts.answer?.(call);
    const result = answered as { isError?: boolean } | undefined;
    return result?.isError === true ? (result as ReturnType<typeof failure>) : toolResult(answered ?? {});
  };
  bridge.onmessage = async (params) => {
    messages.push(textOf(params.content));
    return {};
  };
  bridge.onupdatemodelcontext = async (params) => {
    contexts.push(textOf(params.content));
    return {};
  };
  await bridge.connect(new PostMessageTransport(viewWindow, viewWindow));
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(viewHtml(view));
  doc.close();
  await until('oninitialized', () => initialized);
  await bridge.sendToolInput({ arguments: opts.args });
  await bridge.sendToolResult(toolResult(opts.data));
  const shown = () => doc.getElementById('app')!.textContent ?? '';
  await until('the view to draw', () => !shown().includes('Loading'));
  const button = (label: string) =>
    [...doc.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === label);
  return {
    doc,
    calls,
    messages,
    contexts,
    shown,
    button,
    press: (label) => {
      const found = button(label);
      if (!found) throw new Error(`no "${label}" button; the view shows: ${shown()}`);
      found.click();
    },
    close: () => bridge.close(),
  };
}

/** Long enough for a message to cross both windows and be handled: proves that something was NOT sent. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 40));
const input = (v: Mounted) => v.doc.querySelector<HTMLInputElement>('.act input')!;
const content = (v: Mounted) => v.doc.querySelector<HTMLFieldSetElement>('fieldset.content')!;

const ORDER = {
  id: '0b0e1c9e-1111-4222-8333-444455556666',
  status: 'needs_fulfillment',
  platform: 'ebay',
  orderNumber: 'A-1001',
  platformOrderId: 'EB-9',
  sku: 'SKU-42',
  itemTitle: 'Vintage Levi 501',
  itemImageUrl: 'https://cdn.crossly.net/p/levi.jpg',
  salePrice: 24,
  buyerUsername: 'pat',
};
const ORDERS = { tool: 'list_orders', args: { status: 'needs_fulfillment' }, data: { data: [ORDER] } };
const SHIPPED = { data: [{ ...ORDER, status: 'shipped', trackingNumber: '9400111899223' }] };

describe('orders view: item title, details and the two writes', () => {
  it('names the item by its title, with a photo only from Crossly origins; falls back to the SKU text', async () => {
    const v = await mount('orders', {
      ...ORDERS,
      capabilities: FULL,
      data: {
        data: [
          ORDER,
          { ...ORDER, id: 'o2', itemTitle: 'Wool coat', itemImageUrl: 'https://evil.example/x.jpg' },
          { ...ORDER, id: 'o3', itemTitle: undefined, itemImageUrl: 'https://crossly.net.evil.example/x.jpg' },
          { ...ORDER, id: 'o4', itemTitle: undefined, itemImageUrl: undefined, sku: undefined, quantity: 2 },
        ],
      },
    });
    const titles = [...v.doc.querySelectorAll('.row-title')].map((el) => el.textContent);
    expect(titles).toEqual(['Vintage Levi 501', 'Wool coat', 'SKU-42', '2 items']);
    expect(v.shown()).toContain('SKU SKU-42'); // beside a title, the SKU moves to the meta line
    const photos = [...v.doc.querySelectorAll('img')].map((img) => img.getAttribute('src'));
    expect(photos).toEqual(['https://cdn.crossly.net/p/levi.jpg']);
    await v.close();
  });

  it('Add tracking with a carrier: nothing before Confirm, then submit_tracking, a refresh, the model told', async () => {
    const v = await mount('orders', {
      ...ORDERS,
      capabilities: FULL,
      answer: (call) => (call.name === 'list_orders' ? SHIPPED : { jobId: 'j1' }),
    });
    v.press('Add tracking');
    expect(v.shown()).not.toContain('Enter the tracking number.');
    v.press('Continue'); // an empty number goes nowhere
    expect(v.shown()).toContain('Enter the tracking number.');
    input(v).value = ' 9400111899223 ';
    v.doc.querySelector<HTMLSelectElement>('.act select')!.value = 'usps';
    v.press('Continue');
    expect(v.shown()).toContain(
      'Add tracking number 9400111899223 (USPS) to order A-1001 (eBay). The order is marked shipped, and eBay gets ' +
        'the tracking number for the buyer.',
    );
    await settle();
    expect(v.calls).toEqual([]);

    v.press('Confirm');
    await until('the refreshed queue', () => v.shown().includes('Shipped'));
    expect(v.calls).toEqual([
      {
        name: 'submit_tracking',
        arguments: {
          id: ORDER.id,
          trackingNumber: '9400111899223',
          carrier: 'usps',
          idempotencyKey: expect.stringMatching(KEY),
        },
      },
      { name: 'list_orders', arguments: ORDERS.args },
    ]);
    expect(v.shown()).toContain('Tracking 9400111899223 (USPS) added to order A-1001 (eBay); it is marked shipped.');
    expect(v.button('Add tracking')).toBeUndefined(); // the refreshed order no longer needs shipping
    await until('the model context', () => v.contexts.length === 1);
    expect(v.contexts[0]).toBe(
      'Tracking 9400111899223 (USPS) added to order A-1001 (eBay); it is marked shipped. The seller did this in the ' +
        'Crossly Orders view: it called submit_tracking with ' +
        `{"id":"${ORDER.id}","trackingNumber":"9400111899223","carrier":"usps"}.`,
    );
    expect(v.messages).toEqual([]);
    await v.close();
  });

  it('Add tracking without a carrier goes to order_update with the number alone', async () => {
    const v = await mount('orders', { ...ORDERS, capabilities: FULL, answer: () => SHIPPED });
    v.press('Add tracking');
    input(v).value = '1Z999';
    v.press('Continue');
    expect(v.shown()).toContain('Add tracking number 1Z999 to order A-1001 (eBay).');
    v.press('Confirm');
    await until('the write and the refresh', () => v.calls.length === 2);
    expect(v.calls[0]).toEqual({
      name: 'order_update',
      arguments: { id: ORDER.id, trackingNumber: '1Z999', idempotencyKey: expect.stringMatching(KEY) },
    });
    await v.close();
  });

  it('Mark shipped: a confirm sentence, then order_update with status shipped', async () => {
    const v = await mount('orders', { ...ORDERS, capabilities: FULL, answer: () => SHIPPED });
    v.press('Mark shipped');
    expect(v.shown()).toContain(
      'Mark order A-1001 (eBay) as shipped, without a tracking number. eBay is told it has shipped.',
    );
    await settle();
    expect(v.calls).toEqual([]);
    v.press('Confirm');
    await until('the write and the refresh', () => v.calls.length === 2);
    expect(v.calls).toEqual([
      {
        name: 'order_update',
        arguments: { id: ORDER.id, status: 'shipped', idempotencyKey: expect.stringMatching(KEY) },
      },
      { name: 'list_orders', arguments: ORDERS.args },
    ]);
    await until('the outcome', () => v.shown().includes('Order A-1001 (eBay) marked shipped.'));
    await v.close();
  });

  it('Cancel sends nothing, at the form and at the confirm step', async () => {
    const v = await mount('orders', { ...ORDERS, capabilities: FULL });
    v.press('Add tracking');
    v.press('Cancel');
    expect(v.doc.querySelector('.act')).toBeNull();
    v.press('Mark shipped');
    v.press('Cancel');
    expect(v.doc.querySelector('.act')).toBeNull();
    v.press('Add tracking');
    input(v).value = '1Z999';
    v.press('Continue');
    v.press('Cancel');
    expect(v.doc.querySelector('.act')).toBeNull();
    await settle();
    expect(v.calls).toEqual([]);
    expect(v.messages).toEqual([]);
    expect(v.contexts).toEqual([]);
    await v.close();
  });

  it('a failed write shows a plain sentence, never the error text; Confirm again repeats the same key', async () => {
    const v = await mount('orders', { ...ORDERS, capabilities: FULL, answer: failure });
    v.press('Mark shipped');
    expect(v.shown()).not.toContain(FAILED);
    v.press('Confirm');
    await until('the failure message', () => v.shown().includes(FAILED));
    expect(v.shown()).not.toContain('23505');
    expect(v.shown()).not.toContain('constraint');
    expect(v.calls).toHaveLength(1); // no refresh after a failure
    expect(v.contexts).toEqual([]);
    v.press('Confirm');
    await until('the second attempt', () => v.calls.length === 2);
    expect(v.calls[0]!.arguments!.idempotencyKey).toMatch(KEY);
    expect(v.calls[1]!.arguments!.idempotencyKey).toBe(v.calls[0]!.arguments!.idempotencyKey);
    await v.close();
  });

  it('one call at a time: during a write the controls are disabled and a second click sends nothing', async () => {
    let finish: (value: unknown) => void = () => {};
    const v = await mount('orders', {
      ...ORDERS,
      capabilities: FULL,
      answer: (call) => (call.name === 'order_update' ? new Promise((resolve) => (finish = resolve)) : SHIPPED),
    });
    v.press('Mark shipped');
    v.press('Confirm');
    await until('the write to reach the host', () => v.calls.length === 1);
    expect(content(v).disabled).toBe(true);
    expect(v.doc.querySelector<HTMLButtonElement>('button.refresh')!.disabled).toBe(true);
    v.press('Confirm');
    v.press('Refresh');
    await settle();
    expect(v.calls).toHaveLength(1);
    finish({});
    await until('the refresh', () => v.calls.length === 2);
    await until('the controls back', () => !content(v).disabled);
    await v.close();
  });

  it('Details reads get_order and shows facts, never the street address', async () => {
    const v = await mount('orders', {
      ...ORDERS,
      capabilities: FULL,
      answer: () => ({
        ...ORDER,
        platformFee: 3.1,
        shippingCharged: 5,
        lineItems: [{ sku: 'SKU-42', quantity: 1, unitPrice: 24 }],
        buyerAddress: { addresseeName: 'Pat Doe', street1: '1 Secret Lane', city: 'Austin', state: 'TX', country: 'US' },
        buyerEmail: 'pat@example.com',
      }),
    });
    v.press('Details');
    await until('the details', () => v.shown().includes('Marketplace fee'));
    expect(v.calls).toEqual([{ name: 'get_order', arguments: { id: ORDER.id } }]);
    for (const text of ['SKU-42 × 1 at $24.00', '$3.10', 'Shipping charged', 'Austin, TX, US']) {
      expect(v.shown(), text).toContain(text);
    }
    expect(v.shown()).not.toContain('Secret Lane');
    expect(v.shown()).not.toContain('pat@example.com');
    expect(v.button('Details')!.getAttribute('aria-expanded')).toBe('true');
    v.press('Details');
    expect(v.doc.querySelector('.details')).toBeNull();
    expect(v.contexts).toEqual([]); // a read tells the model nothing
    await v.close();
  });

  it('a host that does not pass tool calls to the server gets the read-only queue: no action buttons', async () => {
    const v = await mount('orders', {
      ...ORDERS,
      capabilities: { message: { text: {} }, updateModelContext: { text: {} } },
    });
    expect(v.shown()).toContain('Vintage Levi 501');
    expect(v.doc.querySelectorAll('.content button')).toHaveLength(0);
    expect(v.doc.querySelector<HTMLButtonElement>('button.refresh')!.hidden).toBe(true);
    await v.close();
  });
});

const LISTING = { id: 'l1', title: 'Vintage Levi 501', price: '48.00', currency: 'USD', status: 'active' };
const LISTING_FULL = {
  ...LISTING,
  platformListings: [
    { platform: 'ebay', status: 'active' },
    { platform: 'mercari', status: 'active' },
    { platform: 'depop', status: 'ended' },
  ],
};
/** GET /v1/accounts rows: status is 'active', 'needs_reauth' or 'archived'. */
const ACCOUNTS = {
  data: [
    { platform: 'mercari', status: 'active' },
    { platform: 'poshmark', status: 'active' },
    { platform: 'poshmark', status: 'active', accountSlot: 2 },
    { platform: 'depop', status: 'active' },
    { platform: 'grailed', status: 'needs_reauth' },
    { platform: 'vinted', status: 'archived' },
  ],
};
/** GET /v1/connections rows: usable when isActive is true. */
const CONNECTIONS = {
  data: [
    { platform: 'ebay', isActive: true },
    { platform: 'etsy', isActive: true },
    { platform: 'etsy', isActive: true, shopUrl: 'https://second.example' },
    { platform: 'shopify', isActive: false },
    { platform: 'depop', isActive: true },
  ],
};
const LISTINGS = { tool: 'list_listings', args: { status: 'active' }, data: { data: [LISTING] } };
const listingServer = (call: Call): unknown =>
  call.name === 'get_listing'
    ? LISTING_FULL
    : call.name === 'list_platform_accounts'
      ? ACCOUNTS
      : call.name === 'list_connections'
        ? CONNECTIONS
        : { data: [LISTING] };
const boxes = (v: Mounted) => [...v.doc.querySelectorAll<HTMLInputElement>('.act input[type=checkbox]')];
const tick = (v: Mounted, platform: string): void => {
  boxes(v).find((box) => box.value === platform)!.checked = true;
};

describe('listings view: edit price, delist, crosspost', () => {
  it('Edit price: update_listing with the price alone, after a confirm that warns about live marketplaces', async () => {
    const v = await mount('listings', { ...LISTINGS, capabilities: FULL, answer: listingServer });
    v.press('Edit price');
    expect(input(v).value).toBe('48');
    input(v).value = '0';
    v.press('Continue');
    expect(v.shown()).toContain('Enter a price above zero.');
    input(v).value = '$45.50';
    v.press('Continue');
    expect(v.shown()).toContain(
      'Change the price of "Vintage Levi 501" from $48.00 to $45.50. Where this listing is live, its price changes ' +
        'on those marketplaces too.',
    );
    await settle();
    expect(v.calls).toEqual([]);
    v.press('Confirm');
    await until('the write and the refresh', () => v.calls.length === 2);
    expect(v.calls).toEqual([
      {
        name: 'update_listing',
        arguments: { id: 'l1', changes: { price: 45.5 }, idempotencyKey: expect.stringMatching(KEY) },
      },
      { name: 'list_listings', arguments: LISTINGS.args },
    ]);
    await until('the outcome', () => v.shown().includes('Price of "Vintage Levi 501" changed to $45.50.'));
    await until('the model context', () => v.contexts.length === 1);
    expect(v.contexts[0]).toContain('update_listing with {"id":"l1","changes":{"price":45.5}}');
    expect(v.contexts[0]).not.toContain('idempotencyKey');
    await v.close();
  });

  it('Delist on a grid card: reads where it is live, offers only those, sends exactly the ticked ones', async () => {
    const v = await mount('listings', { ...LISTINGS, capabilities: FULL, answer: listingServer });
    v.press('Delist');
    await until('the marketplaces', () => v.shown().includes('Delist from'));
    expect(v.calls).toEqual([{ name: 'get_listing', arguments: { id: 'l1' } }]);
    expect(boxes(v).map((box) => [box.value, box.checked])).toEqual([
      ['ebay', false],
      ['mercari', false],
    ]);
    v.press('Continue'); // nothing ticked: nowhere to go
    expect(v.shown()).toContain('Choose at least one marketplace.');
    tick(v, 'ebay');
    v.press('Continue');
    expect(v.shown()).toContain('Delist "Vintage Levi 501" from eBay. It stops being for sale there.');
    await settle();
    expect(v.calls).toHaveLength(1);
    v.press('Confirm');
    await until('the write and the refresh', () => v.calls.length === 3);
    expect(v.calls.slice(1)).toEqual([
      { name: 'delist', arguments: { id: 'l1', platforms: ['ebay'], idempotencyKey: expect.stringMatching(KEY) } },
      { name: 'list_listings', arguments: LISTINGS.args },
    ]);
    await until('the outcome', () => v.shown().includes('Delisting "Vintage Levi 501" from eBay has started.'));
    await v.close();
  });

  it('one listing (get_listing): the same actions beside its marketplace chips, with no extra read', async () => {
    const v = await mount('listings', {
      tool: 'get_listing',
      args: { id: 'l1' },
      data: LISTING_FULL,
      capabilities: FULL,
      answer: listingServer,
    });
    for (const text of ['eBay', 'Mercari', 'Depop · ended']) expect(v.shown(), text).toContain(text);
    for (const label of ['Edit price', 'Crosspost', 'Delist']) expect(v.button(label), label).toBeDefined();
    v.press('Delist');
    await until('the marketplaces', () => boxes(v).length === 2);
    tick(v, 'ebay');
    tick(v, 'mercari');
    v.press('Continue');
    expect(v.shown()).toContain('Delist "Vintage Levi 501" from eBay and Mercari.');
    v.press('Confirm');
    await until('the write and the refresh', () => v.calls.length === 2);
    expect(v.calls).toEqual([
      {
        name: 'delist',
        arguments: { id: 'l1', platforms: ['ebay', 'mercari'], idempotencyKey: expect.stringMatching(KEY) },
      },
      { name: 'get_listing', arguments: { id: 'l1' } },
    ]);
    await v.close();
  });

  it('a host that names no tool: the refresh after a write calls the read the data came from, by its shape', async () => {
    const one = await mount('listings', {
      tool: null,
      args: { id: 'l1' },
      data: LISTING_FULL,
      capabilities: FULL,
      answer: listingServer,
    });
    one.press('Edit price');
    input(one).value = '40';
    one.press('Continue');
    one.press('Confirm');
    await until('the write and the refresh', () => one.calls.length === 2);
    expect(one.calls.map((call) => call.name)).toEqual(['update_listing', 'get_listing']);
    expect(one.calls[1]!.arguments).toEqual({ id: 'l1' });
    await one.close();

    const many = await mount('listings', { ...LISTINGS, tool: null, capabilities: FULL, answer: listingServer });
    await until('Refresh', () => many.button('Refresh')!.hidden === false);
    many.press('Refresh');
    await until('the refresh', () => many.calls.length === 1);
    expect(many.calls).toEqual([{ name: 'list_listings', arguments: LISTINGS.args }]);
    await many.close();
  });

  it('Crosspost: picks from marketplaces the seller has and is not live on, then asks in the conversation', async () => {
    const v = await mount('listings', { ...LISTINGS, capabilities: FULL, answer: listingServer });
    v.press('Crosspost');
    await until('the marketplaces', () => v.shown().includes('Crosspost to'));
    expect(v.calls).toEqual([
      { name: 'get_listing', arguments: { id: 'l1' } },
      { name: 'list_platform_accounts', arguments: {} },
      { name: 'list_connections', arguments: {} },
    ]);
    // Both lists merged, each marketplace once (Poshmark has two accounts, Etsy two connections, Depop is in both).
    // Not eBay or Mercari (live there already), not Grailed (needs_reauth), Vinted (archived) or Shopify (inactive).
    expect(boxes(v).map((box) => box.value)).toEqual(['poshmark', 'depop', 'etsy']);
    tick(v, 'poshmark');
    tick(v, 'etsy');
    v.press('Continue');
    expect(v.shown()).toContain('Ask the assistant to crosspost "Vintage Levi 501" to Poshmark and Etsy.');
    await settle();
    expect(v.messages).toEqual([]);
    v.press('Confirm');
    await until('the message', () => v.messages.length === 1);
    expect(v.messages).toEqual(['Crosspost my listing "Vintage Levi 501" (listing id l1) to Poshmark and Etsy.']);
    expect(v.calls).toHaveLength(3); // three reads; the view itself calls no crosspost tool
    await until('the outcome', () => v.shown().includes('Sent to the conversation.'));
    await v.close();
  });

  it('Crosspost: one of the two reads failing leaves the marketplaces of the other; both failing says so', async () => {
    const failing = (...names: string[]) => (call: Call) => (names.includes(call.name) ? failure() : listingServer(call));
    const noConnections = await mount('listings', {
      ...LISTINGS,
      capabilities: FULL,
      answer: failing('list_connections'),
    });
    noConnections.press('Crosspost');
    await until('the marketplaces', () => noConnections.shown().includes('Crosspost to'));
    expect(boxes(noConnections).map((box) => box.value)).toEqual(['poshmark', 'depop']);
    expect(noConnections.shown()).not.toContain('23505');
    await noConnections.close();

    const noAccounts = await mount('listings', {
      ...LISTINGS,
      capabilities: FULL,
      answer: failing('list_platform_accounts'),
    });
    noAccounts.press('Crosspost');
    await until('the marketplaces', () => noAccounts.shown().includes('Crosspost to'));
    expect(boxes(noAccounts).map((box) => box.value)).toEqual(['etsy', 'depop']);
    await noAccounts.close();

    const neither = await mount('listings', {
      ...LISTINGS,
      capabilities: FULL,
      answer: failing('list_platform_accounts', 'list_connections'),
    });
    neither.press('Crosspost');
    await until('the message', () =>
      neither.shown().includes('This could not be loaded. Try again, or ask the assistant.'),
    );
    expect(neither.calls.map((call) => call.name)).toEqual(['get_listing', 'list_platform_accounts', 'list_connections']);
    expect(neither.shown()).not.toContain('23505');
    expect(neither.button('Continue')).toBeUndefined();
    await neither.close();
  });

  it('Cancel sends nothing; a failed write shows the plain sentence only', async () => {
    const v = await mount('listings', {
      ...LISTINGS,
      capabilities: FULL,
      answer: (call) => (call.name === 'update_listing' ? failure() : listingServer(call)),
    });
    v.press('Edit price');
    input(v).value = '40';
    v.press('Continue');
    v.press('Cancel');
    await settle();
    expect(v.calls).toEqual([]);
    v.press('Edit price');
    input(v).value = '40';
    v.press('Continue');
    v.press('Confirm');
    await until('the failure message', () => v.shown().includes(FAILED));
    expect(v.shown()).not.toContain('23505');
    expect(v.calls).toHaveLength(1);
    expect(v.shown()).toContain('$48.00'); // the card still shows the old price
    await v.close();
  });

  it('a read that fails says so plainly and offers nothing to confirm', async () => {
    const v = await mount('listings', { ...LISTINGS, capabilities: FULL, answer: failure });
    v.press('Delist');
    await until('the message', () => v.shown().includes('This could not be loaded. Try again, or ask the assistant.'));
    expect(v.shown()).not.toContain('23505');
    expect(v.button('Confirm')).toBeUndefined();
    expect(v.button('Continue')).toBeUndefined();
    await v.close();
  });

  it('host capabilities decide the controls: no messages, no Crosspost; no server tools, no buttons', async () => {
    const noMessage = await mount('listings', { ...LISTINGS, capabilities: { serverTools: {} }, answer: listingServer });
    expect(noMessage.button('Crosspost')).toBeUndefined();
    expect(noMessage.button('Edit price')).toBeDefined();
    expect(noMessage.button('Delist')).toBeDefined();
    // Without updateModelContext a write still works; the host is simply not sent that request.
    noMessage.press('Edit price');
    input(noMessage).value = '40';
    noMessage.press('Continue');
    noMessage.press('Confirm');
    await until('the write and the refresh', () => noMessage.calls.length === 2);
    await settle();
    expect(noMessage.contexts).toEqual([]);
    await noMessage.close();

    const readOnly = await mount('listings', { ...LISTINGS, capabilities: { message: { text: {} } } });
    expect(readOnly.shown()).toContain('Vintage Levi 501');
    expect(readOnly.doc.querySelectorAll('.content button')).toHaveLength(0);
    await readOnly.close();
  });
});

describe('sales and today: no writes, only reads and questions', () => {
  const SALES = {
    tool: 'get_analytics_summary',
    args: { days: 30, tz: 'America/New_York' },
    data: { days: 30, sales: 12, revenue: 345.5, fees: 40.25, netProfitCents: 20000 },
  };

  it('sales: a period re-calls the read tool with the new days; Ask about this sends a question', async () => {
    const v = await mount('sales', {
      ...SALES,
      capabilities: FULL,
      answer: () => ({ days: 7, sales: 3, revenue: 80, fees: 9, netProfitCents: 5000 }),
    });
    expect(v.button('30 days')!.getAttribute('aria-pressed')).toBe('true');
    v.press('7 days');
    await until('the last 7 days', () => v.shown().includes('$80.00'));
    expect(v.calls).toEqual([{ name: 'get_analytics_summary', arguments: { days: 7, tz: 'America/New_York' } }]);
    expect(v.shown()).toContain('Last 7 days');
    expect(v.button('7 days')!.getAttribute('aria-pressed')).toBe('true');
    expect(v.button('30 days')!.getAttribute('aria-pressed')).toBe('false');
    await until('the controls back', () => !content(v).disabled);
    v.press('Ask about this');
    await until('the message', () => v.messages.length === 1);
    expect(v.messages).toEqual(['Explain what drove my sales in the last 7 days.']);
    // Refresh now repeats the period on screen.
    await until('the controls back', () => !content(v).disabled);
    v.press('Refresh');
    await until('the refresh', () => v.calls.length === 2);
    expect(v.calls[1]).toEqual({ name: 'get_analytics_summary', arguments: { days: 7, tz: 'America/New_York' } });
    expect(v.contexts).toEqual([]);
    await v.close();
  });

  it('sales: a period that fails to load keeps the last numbers and says so plainly', async () => {
    const v = await mount('sales', { ...SALES, capabilities: FULL, answer: failure });
    v.press('90 days');
    await until('the notice', () => v.shown().includes('Could not load that. Showing the last result.'));
    expect(v.shown()).toContain('$345.50');
    expect(v.shown()).not.toContain('23505');
    expect(v.button('30 days')!.getAttribute('aria-pressed')).toBe('true');
    await v.close();
  });

  it('sales: each control needs its capability', async () => {
    const toolsOnly = await mount('sales', { ...SALES, capabilities: { serverTools: {} } });
    expect(toolsOnly.button('7 days')).toBeDefined();
    expect(toolsOnly.button('Ask about this')).toBeUndefined();
    await toolsOnly.close();
    const messageOnly = await mount('sales', { ...SALES, capabilities: { message: { text: {} } } });
    expect(messageOnly.button('7 days')).toBeUndefined();
    expect(messageOnly.button('Ask about this')).toBeDefined();
    await messageOnly.close();
    const neither = await mount('sales', { ...SALES, capabilities: {} });
    expect(neither.shown()).toContain('$345.50');
    expect(neither.doc.querySelectorAll('.content button')).toHaveLength(0);
    await neither.close();
  });

  const TODAY = {
    tool: 'get_analytics_today',
    args: {},
    data: { checklist: { ordersToShip: 3, unreadMessages: 0, listingsStaleEnoughToRelist: 2, draftsWaiting: 1 } },
  };

  it('today: a row with something to do asks the assistant for it; a done row is no button; no tool call', async () => {
    const v = await mount('today', { ...TODAY, capabilities: FULL });
    const rows = [...v.doc.querySelectorAll<HTMLButtonElement>('.checklist button')];
    expect(rows.map((b) => b.querySelector('.check-label')!.textContent)).toEqual([
      'Orders to ship',
      'Listings ready to relist',
      'Drafts waiting',
    ]);
    expect(v.shown()).toContain('Inbox read');
    for (const [i, row] of rows.entries()) {
      await until('the controls back', () => !content(v).disabled);
      row.click();
      await until(`message ${i + 1}`, () => v.messages.length === i + 1);
    }
    expect(v.messages).toEqual([
      'Show the orders I need to ship.',
      'Show my listings that are ready to relist.',
      'Show my draft listings.',
    ]);
    expect(v.calls).toEqual([]);
    expect(v.contexts).toEqual([]);
    await v.close();
  });

  it('today: a host that takes no messages gets the plain checklist', async () => {
    const v = await mount('today', { ...TODAY, capabilities: { serverTools: {} } });
    expect(v.shown()).toContain('Orders to ship');
    expect(v.doc.querySelectorAll('.content button')).toHaveLength(0);
    await v.close();
  });
});
