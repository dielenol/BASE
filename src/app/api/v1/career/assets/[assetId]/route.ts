import { jsonError } from "@/lib/http";
import { requireUser } from "@/modules/auth/session";
import { careerAssetResponse } from "@/modules/career/assets";
export async function GET(_request: Request, context: { params: Promise<{ assetId: string }> }) {
  try { const user = await requireUser(); const { assetId } = await context.params; return await careerAssetResponse(assetId, user.id); }
  catch (error) { return jsonError(error); }
}
