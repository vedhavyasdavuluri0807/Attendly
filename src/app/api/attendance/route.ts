import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/backend/http";
import {
  addStudentSubject,
  getStudentSubjects,
  logStudentAttendance,
} from "@/lib/backend/student-service";
import type { AttendanceStatus } from "@/types/student";

export async function GET() {
  try {
    const subjects = await getStudentSubjects();
    return NextResponse.json({ subjects }, { status: 200 });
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
      return NextResponse.json({ subject }, { status: 201 });
    }

    if (body.action === "log_attendance") {
      const log = await logStudentAttendance({
        subject_id: body.subject_id ?? "",
        status: body.status ?? "present",
        session_date: body.session_date,
      });
      return NextResponse.json({ log }, { status: 201 });
    }

    return NextResponse.json({ error: "Invalid attendance action." }, { status: 400 });
  } catch (error) {
    return handleApiError(error);
  }
}

