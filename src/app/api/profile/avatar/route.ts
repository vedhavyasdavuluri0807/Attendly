import { NextRequest } from "next/server";
import { handleApiError, privateJson } from "@/lib/backend/http";
import { uploadAuthenticatedAvatar } from "@/lib/backend/student-service";

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return privateJson({ error: "Avatar file is required." }, 400);
    }

    const avatarUrl = await uploadAuthenticatedAvatar(file);
    return privateJson({ avatar_url: avatarUrl }, 200);
  } catch (error) {
    return handleApiError(error);
  }
}
