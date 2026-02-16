type AsyncFn<T> = () => Promise<T>;

interface RateLimitConfig {
  maxPerMinute: number;
}

class RateLimiter {
  private timestamps: number[] = [];
  private maxPerMinute: number;

  constructor(config: RateLimitConfig) {
    this.maxPerMinute = config.maxPerMinute;
  }

  async acquire(): Promise<void> {
    const now = Date.now();
    this.timestamps = this.timestamps.filter((t) => now - t < 60_000);
    if (this.timestamps.length >= this.maxPerMinute) {
      const oldest = this.timestamps[0];
      const waitMs = 60_000 - (now - oldest);
      await new Promise((r) => setTimeout(r, waitMs));
    }
    this.timestamps.push(Date.now());
  }
}

class Deduplicator {
  private pending = new Map<string, Promise<unknown>>();

  async dedupe<T>(key: string, fn: AsyncFn<T>): Promise<T> {
    const existing = this.pending.get(key);
    if (existing) return existing as Promise<T>;

    const promise = fn().finally(() => this.pending.delete(key));
    this.pending.set(key, promise);
    return promise;
  }
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

class ResultCache {
  private cache = new Map<string, CacheEntry<unknown>>();
  private ttlMs: number;

  constructor(ttlMs: number) {
    this.ttlMs = ttlMs;
  }

  get<T>(key: string): T | undefined {
    const entry = this.cache.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return undefined;
    }
    return entry.value as T;
  }

  set<T>(key: string, value: T): void {
    this.cache.set(key, { value, expiresAt: Date.now() + this.ttlMs });
  }

  invalidate(key: string): void {
    this.cache.delete(key);
  }

  clear(): void {
    this.cache.clear();
  }
}

class Debouncer {
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private delayMs: number;

  constructor(delayMs: number) {
    this.delayMs = delayMs;
  }

  debounce<T>(key: string, fn: AsyncFn<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      const existing = this.timers.get(key);
      if (existing) clearTimeout(existing);

      this.timers.set(
        key,
        setTimeout(() => {
          this.timers.delete(key);
          fn().then(resolve).catch(reject);
        }, this.delayMs),
      );
    });
  }
}

export interface RequestControllerConfig {
  maxPerMinute: number;
  enableDedup: boolean;
  cacheTtlMs?: number;
  debounceMs?: number;
}

const CAPTURE_CONFIG: RequestControllerConfig = {
  maxPerMinute: 20,
  enableDedup: true,
  cacheTtlMs: 30_000,
  debounceMs: 300,
};

export class RequestController {
  private rateLimiter: RateLimiter;
  private deduplicator: Deduplicator;
  private resultCache: ResultCache | null;
  private debouncer: Debouncer | null;
  private config: RequestControllerConfig;

  constructor(config: RequestControllerConfig = CAPTURE_CONFIG) {
    this.config = config;
    this.rateLimiter = new RateLimiter({ maxPerMinute: config.maxPerMinute });
    this.deduplicator = new Deduplicator();
    this.resultCache = config.cacheTtlMs
      ? new ResultCache(config.cacheTtlMs)
      : null;
    this.debouncer = config.debounceMs
      ? new Debouncer(config.debounceMs)
      : null;
  }

  async execute<T>(key: string, fn: AsyncFn<T>): Promise<T> {
    // Check cache first
    if (this.resultCache) {
      const cached = this.resultCache.get<T>(key);
      if (cached !== undefined) return cached;
    }

    const wrapped = async () => {
      await this.rateLimiter.acquire();
      const result = await fn();
      if (this.resultCache) {
        this.resultCache.set(key, result);
      }
      return result;
    };

    // Apply debounce if configured
    const debouncedOrDirect = this.debouncer
      ? () => this.debouncer!.debounce(key, wrapped)
      : wrapped;

    if (this.config.enableDedup) {
      return this.deduplicator.dedupe(key, debouncedOrDirect);
    }
    return debouncedOrDirect();
  }

  invalidateCache(key: string): void {
    this.resultCache?.invalidate(key);
  }

  clearCache(): void {
    this.resultCache?.clear();
  }
}

export const captureController = new RequestController(CAPTURE_CONFIG);
