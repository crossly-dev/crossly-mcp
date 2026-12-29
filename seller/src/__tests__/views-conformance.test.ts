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
