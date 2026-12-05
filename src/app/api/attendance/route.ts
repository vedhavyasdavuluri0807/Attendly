import { NextRequest } from "next/server";
import { handleApiError, privateJson } from "@/lib/backend/http";
import {
  addStudentSubject,
  deleteStudentAttendanceLog,
  getCalendarPageData,
  getStudentSubjects,
  logStudentAttendance,
  updateStudentAttendanceLog,
} from "@/lib/backend/student-service";
import type { AttendanceStatus } from "@/types/student";

export async function GET(request: NextRequest) {
  try {
    const include = request.nextUrl.searchParams.get("include");
    if (include === "logs") {
      const data = await getCalendarPageData();
      return privateJson(data, 200);
    }

    const subjects = await getStudentSubjects();
    return privateJson({ subjects }, 200);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      action?: "add_subject" | "log_attendance";
      code?: string;
      name?: string;
      target_percentage?: number;
      subject_id?: string;
      status?: AttendanceStatus;
      session_date?: string;
      notes?: string | null;
    };

    if (body.action === "add_subject") {
      const subject = await addStudentSubject({
        code: body.code ?? "",
        name: body.name ?? "",
        target_percentage: body.target_percentage,
      });
      return privateJson({ subject }, 201);
    }

    if (body.action === "log_attendance") {
      const result = await logStudentAttendance({
        subject_id: body.subject_id ?? "",
        status: body.status ?? "present",
        session_date: body.session_date,
        notes: body.notes,
      });
      return privateJson(
        {
          log: result.log,
          action: result.action,
          previous_status: result.previous_status,
        },
        result.action === "updated" ? 200 : 201
      );
    }

    return privateJson({ error: "Invalid attendance action." }, 400);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const log = await updateStudentAttendanceLog(body);
    return privateJson({ log }, 200);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const id = request.nextUrl.searchParams.get("id") ?? "";
    await deleteStudentAttendanceLog(id);
    return privateJson({ deleted: true, id }, 200);
  } catch (error) {
    return handleApiError(error);
  }
}
