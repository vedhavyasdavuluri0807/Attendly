import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/backend/http";
import {
  getAuthenticatedProfile,
  updateAuthenticatedProfile,
} from "@/lib/backend/student-service";

export async function GET() {
  try {
    const profile = await getAuthenticatedProfile();
    if (!profile) {
      return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
    }
    return NextResponse.json({ profile }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const profile = await updateAuthenticatedProfile(body);
    return NextResponse.json({ profile }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

