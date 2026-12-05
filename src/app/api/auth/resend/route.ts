import { NextRequest } from "next/server";
import { handleApiError, privateJson } from "@/lib/backend/http";
import { resendVerificationEmail } from "@/lib/backend/student-service";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { email?: string };
    await resendVerificationEmail(body.email ?? "", request.nextUrl.origin);
    return privateJson({ success: true }, 200);
  } catch (error) {
    return handleApiError(error);
  }
}
