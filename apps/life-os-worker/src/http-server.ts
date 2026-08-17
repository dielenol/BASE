import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";

import type { WorkerConfig } from "./config.js";
import type { WorkerHealthState } from "./health.js";
import type { WorkerLogger } from "./logger.js";
import {
  FixedWindowRateLimiter,
  ReplayCache,
  verifyBearer,
  verifyWakeRequest,
  WAKE_SIGNATURE_HEADER,
  WAKE_TIMESTAMP_HEADER,
} from "./security.js";

export interface WakeTarget {
  wake(): void;
}

function sendJson(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, {
    "cache-control": "no-store",
    "content-type": "application/json; charset=utf-8",
    "x-content-type-options": "nosniff",
  });
  response.end(JSON.stringify(value));
}

async function readBody(request: IncomingMessage, maxBytes: number): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.byteLength;
    if (size > maxBytes) throw new BodyTooLargeError();
    chunks.push(buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

class BodyTooLargeError extends Error {}

export class WorkerHttpServer {
  readonly #server: Server;
  readonly #replayCache: ReplayCache;
  readonly #rateLimiter: FixedWindowRateLimiter;

  constructor(
    private readonly config: WorkerConfig,
    private readonly health: WorkerHealthState,
    wakeTarget: WakeTarget,
    private readonly logger: WorkerLogger,
  ) {
    this.#replayCache = new ReplayCache(config.wakeReplayWindowMs);
    this.#rateLimiter = new FixedWindowRateLimiter(config.wakeRateLimitPerMinute);
    this.#server = createServer((request, response) => {
      void this.#handle(request, response, wakeTarget).catch((error) => {
        this.logger.error("http_request_failed", error, {
          method: request.method,
          path: request.url?.split("?", 1)[0] ?? "unknown",
        });
        if (!response.headersSent) sendJson(response, 500, { error: "Internal Server Error" });
        else response.end();
      });
    });
  }

  async #handle(
    request: IncomingMessage,
    response: ServerResponse,
    wakeTarget: WakeTarget,
  ): Promise<void> {
    const path = request.url?.split("?", 1)[0] ?? "/";
    if (path === "/healthz") {
      if (request.method !== "GET") return sendJson(response, 405, { error: "Method Not Allowed" });
      const snapshot = this.health.health();
      const status = snapshot.state === "STOPPED" ? 503 : 200;
      return sendJson(response, status, snapshot);
    }

    if (path === "/readyz") {
      if (request.method !== "GET") return sendJson(response, 405, { error: "Method Not Allowed" });
      if (!verifyBearer(request.headers.authorization, this.config.readyToken)) {
        response.setHeader("www-authenticate", "Bearer");
        return sendJson(response, 401, { error: "Unauthorized" });
      }
      const snapshot = this.health.readiness();
      return sendJson(response, snapshot.ready ? 200 : 503, snapshot);
    }

    if (path === "/internal/wake") {
      if (request.method !== "POST") return sendJson(response, 405, { error: "Method Not Allowed" });
      const nowMs = Date.now();
      const source = request.socket.remoteAddress ?? "unknown";
      let rawBody: string;
      try {
        rawBody = await readBody(request, this.config.wakeBodyLimitBytes);
      } catch (error) {
        if (error instanceof BodyTooLargeError) {
          return sendJson(response, 413, { error: "Payload Too Large" });
        }
        throw error;
      }

      const verification = verifyWakeRequest({
        secret: this.config.wakeSecret,
        timestamp: request.headers[WAKE_TIMESTAMP_HEADER] as string | undefined,
        signature: request.headers[WAKE_SIGNATURE_HEADER] as string | undefined,
        rawBody,
        nowMs,
        replayWindowMs: this.config.wakeReplayWindowMs,
      });
      if (!verification.ok) {
        this.logger.warn("wake_rejected", { reason: verification.reason });
        return sendJson(response, 401, { error: "Unauthorized" });
      }
      if (!this.#replayCache.consume(verification.replayKey, nowMs)) {
        this.logger.warn("wake_rejected", { reason: "replay" });
        return sendJson(response, 409, { error: "Replay Detected" });
      }
      if (!this.#rateLimiter.allow(source, nowMs)) {
        response.setHeader("retry-after", "60");
        return sendJson(response, 429, { error: "Too Many Requests" });
      }

      wakeTarget.wake();
      sendJson(response, 202, { accepted: true });
      return;
    }

    sendJson(response, 404, { error: "Not Found" });
  }

  async listen(): Promise<number> {
    await new Promise<void>((resolve, reject) => {
      const onError = (error: Error) => {
        this.#server.off("listening", onListening);
        reject(error);
      };
      const onListening = () => {
        this.#server.off("error", onError);
        resolve();
      };
      this.#server.once("error", onError);
      this.#server.once("listening", onListening);
      this.#server.listen(this.config.port, this.config.host);
    });
    const address = this.#server.address();
    if (!address || typeof address === "string") {
      throw new Error("worker HTTP listen 주소를 확인할 수 없습니다.");
    }
    return address.port;
  }

  async close(): Promise<void> {
    if (!this.#server.listening) return;
    await new Promise<void>((resolve, reject) => {
      this.#server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }
}
