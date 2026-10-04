/**
 * Test double for the global WebSocket: records outbound frames and
 * lets tests drive the connection (open / receive / close) by hand.
 * Only what roomSocket.ts actually touches — no buffering, no readyState.
 */
export class FakeWebSocket {
  /** Every instance created this run, for grabbing the one under test. */
  static readonly instances: FakeWebSocket[] = [];

  readonly url: string;
  readonly sent: string[] = [];
  isClosed = false;

  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    if (this.isClosed) return;

    this.isClosed = true;
    this.onclose?.();
  }

  /* Test-side drivers ---------------------------------------------- */

  open(): void {
    this.onopen?.();
  }

  receive(message: unknown): void {
    this.onmessage?.({ data: JSON.stringify(message) });
  }

  receiveRaw(data: string): void {
    this.onmessage?.({ data });
  }
}

/** FakeWebSocket masquerading as the WebSocket constructor. */
export const FAKE_WEBSOCKET = FakeWebSocket as unknown as typeof WebSocket;
