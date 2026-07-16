import "server-only";

import { after } from "next/server";

export async function measureServerOperation<T>(
  operation: string,
  work: () => Promise<T>,
): Promise<T> {
  const startedAt = performance.now();
  let status: "ok" | "error" = "ok";

  try {
    return await work();
  } catch (error) {
    status = "error";
    throw error;
  } finally {
    const durationMs = Math.round((performance.now() - startedAt) * 10) / 10;

    if (process.env.NODE_ENV !== "test") {
      after(() => {
        console.info(JSON.stringify({
          level: "info",
          message: "server_operation",
          operation,
          status,
          durationMs,
          region: process.env.VERCEL_REGION ?? "local",
        }));
      });
    }
  }
}
