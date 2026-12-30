import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { validInternalSecret } from "@/lib/internalSecret";
import { validBridgeToken } from "@/lib/bridgeToken";

export async function POST(req: NextRequest) {
  // Fail closed: reject when the secret is missing or mismatched (previously the
  // check was skipped entirely if the env var was empty).
  if (!validInternalSecret(req.headers.get("x-internal-secret"))) {
    return NextResponse.json({ valid: false }, { status: 401 });
  }

  const { token, email } = await req.json();

  if (!token || typeof email !== "string" || !email) {
    return NextResponse.json({ valid: false }, { status: 400 });
  }

  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
  });

  // The web app's own sessions (lib/trackerSession).
  if (user && validBridgeToken(token, email)) {
    return NextResponse.json({ valid: true, email: user.email, name: user.name });
  }

  if (
    !user ||
    !user.desktopOAuthToken ||
    !user.desktopOAuthExpiry ||
    user.desktopOAuthToken !== token ||
    user.desktopOAuthExpiry < new Date()
  ) {
    return NextResponse.json({ valid: false }, { status: 401 });
  }

  // Consume the token — single use
  await prisma.user.update({
    where: { id: user.id },
    data: { desktopOAuthToken: null, desktopOAuthExpiry: null },
  });

  return NextResponse.json({ valid: true, email: user.email, name: user.name });
}
