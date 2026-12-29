/**
 * The action panel of the orders and listings views: the one place a write is sent from.
 *
 * A view opens ONE panel at a time, under the row or card it belongs to. A write is always two steps: the panel first
 * holds the form (or nothing, for a one-click action), then `confirmStep` replaces it with a sentence that says
 * exactly what will happen (which order or listing, which marketplaces, which value) and Confirm / Cancel. Nothing is
 * sent before Confirm; Cancel closes the panel and sends nothing.
 *
 * Every write carries an `idempotencyKey`, made when the confirm step is shown: pressing Confirm again after a
 * failure repeats the SAME key, so a call that did go through on the server is not done twice.
 */
import { button, h } from './shared.js';

/** Shown when a write failed. Never the error's own text. */
export const FAILED = 'That could not be done. Try again, or ask the assistant.';
/** Shown when the data a panel needs could not be read. */
export const NOT_LOADED = 'This could not be loaded. Try again, or ask the assistant.';

let open: HTMLElement | undefined;
let labels = 0;

export function closePanel(): void {
  open?.remove();
  open = undefined;
}

/** Opens the view's one panel at the end of `under`, closing any other. */
export function panel(under: HTMLElement, label: string): HTMLElement {
  closePanel();
  open = h('div', { className: 'act', role: 'group', 'aria-label': label });
  under.append(open);
  return open;
}

/** A sentence in the panel; `alert` when it reports a problem. Focused, so a screen reader reads it. */
export function note(p: HTMLElement, message: string, alert = false): void {
  const line = h('p', { className: alert ? 'act-error' : 'act-text', role: alert ? 'alert' : 'status', tabindex: -1 });
  line.textContent = message;
  p.replaceChildren(line, h('div', { className: 'acts' }, button('Close', closePanel)));
  line.focus();
}

/**
 * The place a form or the confirm step reports a problem: empty (and hidden) until `warn` gives it a sentence, so a
 * screen reader announces it when it appears.
 */
export function problem(): HTMLElement {
  return h('p', { className: 'act-error', role: 'alert', hidden: true });
}

export function warn(line: HTMLElement, message: string): void {
  line.textContent = message;
  line.hidden = !message;
}

/** A labelled control: the label is a real <label for>. */
export function field(label: string, control: HTMLElement): HTMLElement {
  const id = `f${++labels}`;
  control.setAttribute('id', id);
  return h('div', { className: 'field' }, h('label', { for: id }, label), control);
}

/** The buttons under a form: `next` goes on (to the confirm step), Cancel closes. */
export function formButtons(nextLabel: string, next: () => void): HTMLElement {
  return h('div', { className: 'acts' }, button(nextLabel, next, 'btn btn-go'), button('Cancel', closePanel));
}

function newKey(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto === 'object' && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else bytes.forEach((_, i) => (bytes[i] = Math.floor(Math.random() * 256)));
  return `view-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * The confirm step. `says` is the whole truth of what Confirm does. `go` gets the idempotency key and answers whether
 * it worked: true closes the panel, false shows FAILED and leaves Confirm (same key) and Cancel.
 */
export function confirmStep(p: HTMLElement, says: string, go: (idempotencyKey: string) => Promise<boolean>): void {
  const key = newKey();
  const what = h('p', { className: 'act-text', tabindex: -1 }, says);
  const failed = problem();
  const confirm = button(
    'Confirm',
    () => {
      warn(failed, '');
      void go(key).then((ok) => {
        if (ok) closePanel();
        else warn(failed, FAILED);
      });
    },
    'btn btn-go',
  );
  p.replaceChildren(what, failed, h('div', { className: 'acts' }, confirm, button('Cancel', closePanel)));
  what.focus();
}

/** "eBay", "eBay and Mercari", "eBay, Mercari and Depop". */
export function listOf(names: string[]): string {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
