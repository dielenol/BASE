import { assertSameOrigin, jsonError, PublicHttpError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { getFgoAccount, saveFgoAccount } from "@/modules/fgo/repository";
import { FGO_ACCOUNT_MAX_BYTES, fgoRegionSchema, saveFgoAccountSchema } from "@/modules/fgo/schemas";

function privateResponse(response: Response) {
  response.headers.set("cache-control", "private, no-store");
  return response;
}

function regionFrom(request: Request) {
  return fgoRegionSchema.parse(new URL(request.url).searchParams.get("region"));
}

async function readInput(request: Request) {
  const tooLarge = () => new PublicHttpError(413, "FGO_ACCOUNT_TOO_LARGE", "계정 데이터가 너무 큽니다.");
  if (Number(request.headers.get("content-length")) > FGO_ACCOUNT_MAX_BYTES) throw tooLarge();
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError("Missing JSON body");
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > FGO_ACCOUNT_MAX_BYTES) {
        await reader.cancel();
        throw tooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return saveFgoAccountSchema.parse(JSON.parse(Buffer.concat(chunks).toString("utf8")));
}

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    return privateResponse(Response.json(await getFgoAccount(user.id, regionFrom(request))));
  } catch (error) {
    return privateResponse(jsonError(error));
  }
}

export async function PUT(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser();
    const region = regionFrom(request);
    const input = await readInput(request);
    return privateResponse(Response.json(await saveFgoAccount(user.id, region, input.data, input.expectedUpdatedAt)));
  } catch (error) {
    return privateResponse(jsonError(error));
  }
}
