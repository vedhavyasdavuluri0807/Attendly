import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/backend/http";
import { loginStudentAccount } from "@/lib/backend/student-service";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { email?: string; password?: string };
    const profile = await loginStudentAccount(body.email ?? "", body.password ?? "");
    return NextResponse.json({ profile }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

