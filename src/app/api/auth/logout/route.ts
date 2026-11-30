import { destroySession } from "@/lib/auth/session";
import { apiRoute } from "@/lib/http";

export const POST = apiRoute(async () => {
  await destroySession();
  return Response.json({ ok: true });
});
