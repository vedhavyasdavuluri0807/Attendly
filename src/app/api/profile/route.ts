import { NextRequest } from "next/server";
import { handleApiError, privateJson } from "@/lib/backend/http";
import {
  getAuthenticatedProfile,
  updateAuthenticatedProfile,
} from "@/lib/backend/student-service";

export async function GET() {
  try {
    const profile = await getAuthenticatedProfile();
    if (!profile) {
      return privateJson({ error: "Unauthorized", code: "UNAUTHORIZED" }, 401);
    }
    return privateJson({ profile }, 200);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const profile = await updateAuthenticatedProfile(body);
    return privateJson({ profile }, 200);
  } catch (error) {
    return handleApiError(error);
  }
}
