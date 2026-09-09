export class QueueFull extends Error {
  constructor() {
    super("QUEUE_FULL_RETRY_LATER");
  }
}

// Single-process model of bounded work admission, not a durable broker.
export class BoundedQueue {
  #active = 0;
  #waiting = [];
  constructor({ capacity = 3, concurrency = 1 } = {}) {
    if (
      !Number.isInteger(capacity) ||
      !Number.isInteger(concurrency) ||
      concurrency < 1 ||
      capacity < concurrency ||
      capacity > 100
    ) {
      throw new Error("INVALID_CAPACITY");
    }
    this.capacity = capacity;
    this.concurrency = concurrency;
  }
  get size() {
    return this.#active + this.#waiting.length;
  }
  submit(work) {
    if (typeof work !== "function")
      return Promise.reject(new Error("INVALID_WORK"));
    if (this.size >= this.capacity) return Promise.reject(new QueueFull());
    return new Promise((resolve, reject) => {
      this.#waiting.push({ work, resolve, reject });
      this.#drain();
    });
  }
  #drain() {
    while (this.#active < this.concurrency && this.#waiting.length) {
      const entry = this.#waiting.shift();
      this.#active++;
      Promise.resolve()
        .then(entry.work)
        .then(entry.resolve, entry.reject)
        .finally(() => {
          this.#active--;
          this.#drain();
        });
    }
  }
}

export function createVersionedConsumer() {
  let version = 0;
  let value = 0;
  const receipts = new Map();
  return {
    read: () => ({ version, value, effects: receipts.size }),
    apply(event) {
      if (event.schemaVersion !== 1) throw new Error("UNSUPPORTED_SCHEMA");
      if (
        typeof event.id !== "string" ||
        !event.id ||
        !Number.isSafeInteger(event.sequence) ||
        !Number.isSafeInteger(event.delta)
      )
        throw new Error("INVALID_EVENT");
      const payload = JSON.stringify([
        event.schemaVersion,
        event.sequence,
        event.delta,
      ]);
      if (receipts.has(event.id)) {
        if (receipts.get(event.id) !== payload)
          throw new Error("IDEMPOTENCY_CONFLICT");
        return { duplicate: true, ...this.read() };
      }
      if (event.sequence !== version + 1) throw new Error("ORDER_CONFLICT");
      const nextValue = value + event.delta;
      if (!Number.isSafeInteger(nextValue)) throw new Error("INVALID_TOTAL");
      value = nextValue;
      version = event.sequence;
      receipts.set(event.id, payload);
      return { duplicate: false, ...this.read() };
    },
  };
}
