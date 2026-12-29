import { NextRequest, NextResponse } from "next/server";
import { createSignedSessionToken, getServerSession } from "../../../../lib/serverAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await getServerSession(req);
  if (!session) {
    return NextResponse.json(
      { ok: false, authenticated: false },
      { status: 401 }
    );
  }

  const user = {
    ...(session.userId ? { userId: session.userId } : {}),
    role: session.role,
    name: session.name,
    details: session.details,
    identifier: session.identifier,
    selectedYurtId: session.selectedYurtId,
    selectedYurtName: session.selectedYurtName,
    rememberMe: session.rememberMe,
  };
  const tabToken = createSignedSessionToken(user);

  return NextResponse.json(
    {
      ok: true,
      authenticated: true,
      tabToken,
      user,
    },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    }
  );
}
