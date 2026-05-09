import { NextResponse } from "next/server";
import { getAdminStats, hasAdminAccess } from "@/lib/gameStats";

export const runtime = "nodejs";

function getToken(request: Request) {
  const url = new URL(request.url);
  const auth = request.headers.get("authorization");

  if (auth?.startsWith("Bearer ")) {
    return auth.slice("Bearer ".length);
  }

  return url.searchParams.get("token");
}

export async function GET(request: Request) {
  if (!hasAdminAccess(getToken(request))) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  return NextResponse.json(await getAdminStats(url.searchParams.get("player") ?? undefined));
}
