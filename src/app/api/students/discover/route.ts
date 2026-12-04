import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/backend/http";
import { searchStudentsDirectory } from "@/lib/backend/student-service";

export async function GET(request: NextRequest) {
  try {
    const query = request.nextUrl.searchParams.get("q") ?? "";
    const students = await searchStudentsDirectory(query);
    return NextResponse.json({ students }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}

