import { eq } from "drizzle-orm";
import { verifyPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { users } from "@/lib/db/schema";
import { AppError } from "@/lib/errors";
import { apiRoute, readJsonBody } from "@/lib/http";
import { loginSchema } from "@/lib/validation";

export const POST = apiRoute(async (request: Request) => {
  const { email, password } = loginSchema.parse(await readJsonBody(request));

  const [user] = await getDb()
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  // Same response for "no such user" and "wrong password" so the endpoint
  // can't be used to discover which emails have accounts.
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw new AppError(401, "invalid_credentials", "Incorrect email or password.");
  }

  await createSession(user.id);
  return Response.json({ user: { id: user.id, name: user.name, email: user.email } });
});
