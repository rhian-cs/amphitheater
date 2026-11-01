/**
 * Test double for the global WebSocket: records outbound frames and
 * lets tests drive the connection (open / receive / close) by hand.
 * Mirrors the readyState contract roomSocket.ts checks against.
 */

/** WHATWG WebSocket readyState values, by their spec names. */
const READY_STATE = {
  CONNECTING: 0,
  OPEN: 1,
  CLOSING: 2,
  CLOSED: 3,
} as const;

export class FakeWebSocket {
  /** Parity with the real constructor's static WebSocket.OPEN. */
  static readonly OPEN = READY_STATE.OPEN;

  /** Every instance created this run, for grabbing the one under test. */
  static readonly instances: FakeWebSocket[] = [];

  readonly url: string;
  /** The negotiated subprotocol, when the caller asked for one. */
  readonly protocol: string | undefined;
  /** Settable no-op — the layer bridge switches to arraybuffers. */
  binaryType = "blob";
  readonly sent: string[] = [];
  readyState: number = READY_STATE.CONNECTING;
  isClosed = false;
  /** The code the app passed to close(), if any (ROOM4b: the retry
   * code is load-bearing — the server reads intent from it). */
  closeCode: number | null = null;

  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string | ArrayBuffer }) => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(url: string, protocol?: string) {
    this.url = url;
    this.protocol = protocol;
    FakeWebSocket.instances.push(this);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(code?: number): void {
    if (this.isClosed) return;

    this.isClosed = true;
    this.closeCode = code ?? null;
    this.readyState = READY_STATE.CLOSED;
    this.onclose?.();
  }

  /* Test-side drivers ---------------------------------------------- */

  open(): void {
    this.readyState = READY_STATE.OPEN;
    this.onopen?.();
  }

  receive(message: unknown): void {
    this.onmessage?.({ data: JSON.stringify(message) });
  }

  receiveRaw(data: string): void {
    this.onmessage?.({ data });
  }

  /** Delivers a binary PCM frame, as the layer daemon would. */
  receiveBinary(data: ArrayBuffer): void {
    this.onmessage?.({ data });
  }
}

/** FakeWebSocket masquerading as the WebSocket constructor. */
export const FAKE_WEBSOCKET = FakeWebSocket as unknown as typeof WebSocket;
