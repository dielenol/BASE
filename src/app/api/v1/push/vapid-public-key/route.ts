import { jsonError, PublicHttpError } from "@/lib/http";

/**
 * The service worker needs the application server key to re-subscribe after the browser
 * rotates a push subscription, and `public/sw.js` is a static file that cannot read build
 * time environment variables. The VAPID public key is not a secret — it is handed to the
 * push service on every subscribe — so this endpoint stays unauthenticated.
 */
export async function GET() {
  try {
    const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
    if (!key) {
      throw new PublicHttpError(
        503,
        "VAPID_KEY_UNAVAILABLE",
        "VAPID public key가 설정되지 않았습니다.",
      );
    }
    return Response.json({ key }, { headers: { "cache-control": "public, max-age=3600" } });
  } catch (error) {
    return jsonError(error);
  }
}
