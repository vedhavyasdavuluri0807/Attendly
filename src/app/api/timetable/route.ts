import { NextRequest } from "next/server";
import { handleApiError, privateJson } from "@/lib/backend/http";
import {
  createTimetableEntriesBatch,
  createTimetableEntry,
  deleteTimetableEntry,
  getStudentTimetableEntries,
  updateTimetableEntry,
} from "@/lib/backend/student-service";

export async function GET() {
  try {
    const entries = await getStudentTimetableEntries();
    return privateJson({ entries }, 200);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    if (Array.isArray(body.entries)) {
      const result = await createTimetableEntriesBatch(
        body.entries as Record<string, unknown>[]
      );
      return privateJson(result, 201);
    }

    const entry = await createTimetableEntry(body);
    return privateJson({ entry }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const entry = await updateTimetableEntry(body);
    return privateJson({ entry }, 200);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const id = request.nextUrl.searchParams.get("id") ?? "";
    await deleteTimetableEntry(id);
    return privateJson({ deleted: true, id }, 200);
  } catch (error) {
    return handleApiError(error);
  }
}
