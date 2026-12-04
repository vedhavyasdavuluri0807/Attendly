import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/backend/http";
import { uploadAuthenticatedAvatar } from "@/lib/backend/student-service";

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Avatar file is required." }, { status: 400 });
    }

    const avatarUrl = await uploadAuthenticatedAvatar(file);
    return NextResponse.json({ avatar_url: avatarUrl }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
