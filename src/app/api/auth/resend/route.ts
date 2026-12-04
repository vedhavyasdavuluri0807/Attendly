import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/backend/http";
import { resendVerificationEmail } from "@/lib/backend/student-service";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { email?: string };
    await resendVerificationEmail(body.email ?? "", request.nextUrl.origin);
    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
