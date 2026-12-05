import { handleApiError, privateJson } from "@/lib/backend/http";
import { logoutStudentAccount } from "@/lib/backend/student-service";

export async function POST() {
  try {
    await logoutStudentAccount();
    return privateJson({ success: true }, 200);
  } catch (error) {
    return handleApiError(error);
  }
}
