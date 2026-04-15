import { HttpAgent } from "@ag-ui/client";
import type { RunAgentInput, BaseEvent } from "@ag-ui/core";
import { type Observable, shareReplay, finalize } from "rxjs";

/**
 * HttpAgent subclass that implements connect().
 *
 * The base HttpAgent.connect() throws ConnectNotImplementedError, which
 * CopilotKit silently catches — so no reconnect request is ever sent on
 * page load/reload. This subclass delegates connect() to run(), which
 * sends the same POST request. The backend's empty-query detection
 * triggers the checkpointer-based reconnect path, restoring state.
 *
 * Uses shareReplay to deduplicate concurrent connect calls (React
 * StrictMode double-mount and CopilotKit internals can fire connect()
 * multiple times for the same threadId).
 */
export class ConnectableHttpAgent extends HttpAgent {
  private _connectCache?: Map<string, Observable<BaseEvent>>;

  protected connect(input: RunAgentInput): Observable<BaseEvent> {
    if (!this._connectCache) this._connectCache = new Map();
    const key = input.threadId ?? "";

    const cached = this._connectCache.get(key);
    if (cached) return cached;

    const shared$ = this.run(input).pipe(
      // refCount: false keeps the source alive even if the first
      // subscriber (StrictMode mount 1) unsubscribes before mount 2.
      shareReplay({ bufferSize: 100, refCount: false }),
      finalize(() => this._connectCache.delete(key)),
    );

    this._connectCache.set(key, shared$);
    return shared$;
  }
}
