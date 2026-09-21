import { z } from "zod";

import { jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { searchWorkspace } from "@/modules/search/repository";

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    const query = z.string().trim().max(200).parse(new URL(request.url).searchParams.get("q") ?? "");
    return Response.json({ results: await searchWorkspace(user.id, query) }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return jsonError(error); }
}
