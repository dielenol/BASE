import { AsyncLocalStorage } from "node:async_hooks";
import { Pool, type PoolClient } from "pg";

type ConnectCallback = Parameters<Pool["connect"]>[0];

/** Attribute release cleanup to the checkout, rather than a reused TCP socket. */
export class RequestContextPool extends Pool {
  override connect(): Promise<PoolClient>;
  override connect(callback: ConnectCallback): void;
  override connect(callback?: ConnectCallback): Promise<PoolClient> | void {
    const runInCheckout = AsyncLocalStorage.snapshot();
    const bindRelease = (client: PoolClient, original: PoolClient["release"]) => {
      // pg installs a fresh release guard for each checkout. Preserve that exact
      // function and use the same wrapper for both client.release and done.
      const release: PoolClient["release"] = (error) => runInCheckout(() => original.call(client, error));
      client.release = release;
      return release;
    };

    if (typeof callback === "function") {
      return super.connect((error, client, done) => {
        const release = client ? bindRelease(client, done) : done;
        runInCheckout(callback, error, client, release);
      });
    }

    return super.connect().then((client) => {
      bindRelease(client, client.release);
      return client;
    });
  }
}
