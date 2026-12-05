import { NextRequest } from "next/server";
import { handleApiError, privateJson } from "@/lib/backend/http";
import { registerStudentAccount } from "@/lib/backend/student-service";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const sanitized = { ...body };
    delete sanitized.attendly_id;
    delete sanitized.id;

    const origin = request.nextUrl.origin;
    const result = await registerStudentAccount(sanitized, origin);

    return privateJson(
      {
        profile: result.profile,
        requiresEmailVerification: result.requiresEmailVerification,
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
