import { NextRequest } from "next/server";
import { handleApiError, privateJson } from "@/lib/backend/http";
import { searchStudentsDirectory } from "@/lib/backend/student-service";

export async function GET(request: NextRequest) {
  try {
    const query = request.nextUrl.searchParams.get("q") ?? "";
    const students = await searchStudentsDirectory(query);
    return privateJson({ students }, 200);
  } catch (error) {
    return handleApiError(error);
  }
}
