export interface ReqTaskQueueOptions {
  name: string;
  logger?: Pick<Console, "log" | "warn" | "error">;
}

/**
 * A tiny in-memory serial task queue.
 *
 * Goals:
 * - Serialize room work to make shutdown draining reliable.
 * - Provide a bounded waiting API (waitForIdle) for graceful shutdown.
 * - Keep it framework-agnostic so it can live under src/common.
 */
export class ReqTaskQueue {
  private readonly name: string;
  private readonly logger: Pick<Console, "log" | "warn" | "error">;

  private stopped = false;
  private tail: Promise<void> = Promise.resolve();
  private pendingCountValue = 0;
  private idleWaiters: Array<() => void> = [];

  constructor(options: ReqTaskQueueOptions) {
    this.name = options.name;
    this.logger = options.logger ?? console;
  }

  get pendingCount(): number {
    return this.pendingCountValue;
  }

  get isStopped(): boolean {
    return this.stopped;
  }

  stop(reason?: string): void {
    if (this.stopped) return;
    this.stopped = true;
    this.logger.log(
      `[queue] stop name=${this.name} pending=${this.pendingCountValue} reason=${reason ?? "-"}`
    );
  }

  enqueue<T>(label: string, fn: () => Promise<T> | T): Promise<T> {
    if (this.stopped) {
      return Promise.reject(new Error("queue is stopped"));
    }

    this.pendingCountValue++;

    const run = async (): Promise<T> => {
      try {
        return await fn();
      } finally {
        this.pendingCountValue--;
        this.notifyIfIdle();
      }
    };

    // Chain execution regardless of previous failures.
    const resultPromise = this.tail.then(run, run);

    // Keep tail as void promise.
    this.tail = resultPromise.then(
      (): void => undefined,
      (): void => undefined
    );

    // Best-effort debug logging for visibility.
    this.tail.catch(((): void => undefined));

    return resultPromise;
  }

  async waitForIdle(timeoutMs: number, reason?: string): Promise<void> {
    const deadline = Date.now() + Math.max(0, timeoutMs);

    while (this.pendingCountValue > 0) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        this.logger.warn(
          `[queue] waitForIdle timeout name=${this.name} pending=${this.pendingCountValue} reason=${reason ?? "-"}`
        );
        return;
      }

      await Promise.race([
        new Promise<void>((resolve): void => {
          this.idleWaiters.push(resolve);
        }),
        ReqTaskQueue.sleep(Math.min(remaining, 250)),
      ]);
    }

    this.logger.log(
      `[queue] idle name=${this.name} reason=${reason ?? "-"}`
    );
  }

  private notifyIfIdle(): void {
    if (this.pendingCountValue !== 0) return;
    const waiters = this.idleWaiters;
    this.idleWaiters = [];
    waiters.forEach((fn): void => {
      fn();
    });
  }

  private static sleep(ms: number): Promise<void> {
    return new Promise<void>((resolve) => setTimeout(resolve, ms));
  }
}
