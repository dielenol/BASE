import { jsonError } from "@/lib/http";
import { careerAssetResponse } from "@/modules/career/assets";
export async function GET(_request: Request, context: { params: Promise<{ assetId: string }> }) {
  try { const { assetId } = await context.params; return await careerAssetResponse(assetId); }
  catch (error) { const response = jsonError(error); response.headers.set("cache-control", "private, no-store, max-age=0"); return response; }
}
