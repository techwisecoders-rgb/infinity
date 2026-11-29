import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const SERVER_BUILD_ID = process.env.NEXT_PUBLIC_BUILD_ID || "dev";

export async function GET() {
  return NextResponse.json(
    { buildId: SERVER_BUILD_ID },
    {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        Pragma: "no-cache",
        Expires: "0",
      },
    },
  );
}
