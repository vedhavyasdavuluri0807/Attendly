import { NextRequest } from "next/server";
import { handleApiError, privateJson } from "@/lib/backend/http";
import {
  addStudentSubject,
  getStudentSubjects,
  logStudentAttendance,
} from "@/lib/backend/student-service";
import type { AttendanceStatus } from "@/types/student";

export async function GET() {
  try {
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
      const log = await logStudentAttendance({
        subject_id: body.subject_id ?? "",
        status: body.status ?? "present",
        session_date: body.session_date,
      });
      return privateJson({ log }, 201);
    }

    return privateJson({ error: "Invalid attendance action." }, 400);
  } catch (error) {
    return handleApiError(error);
  }
}
