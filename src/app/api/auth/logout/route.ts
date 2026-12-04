import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/backend/http";
import { logoutStudentAccount } from "@/lib/backend/student-service";

export async function POST() {
  try {
    await logoutStudentAccount();
    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

