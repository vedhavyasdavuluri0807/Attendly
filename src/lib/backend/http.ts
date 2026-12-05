import { NextResponse } from "next/server";

export const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate, max-age=0",
};

export function privateJson<T>(data: T, status: number = 200) {
  return NextResponse.json(data, {
    status,
    headers: PRIVATE_NO_STORE_HEADERS,
  });
}

export class BackendError extends Error {
  status: number;
  code: string;
  fieldErrors?: Record<string, string[]>;

  constructor(
    message: string,
    status: number = 400,
    code: string = "BAD_REQUEST",
    fieldErrors?: Record<string, string[]>
  ) {
    super(message);
    this.name = "BackendError";
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

export function handleApiError(error: unknown) {
  if (error instanceof BackendError) {
    return NextResponse.json(
      {
        error: error.message,
        code: error.code,
        fieldErrors: error.fieldErrors,
      },
      { status: error.status, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const message = error instanceof Error ? error.message : "Unexpected server error.";
  return NextResponse.json(
    {
      error: message,
      code: "INTERNAL_ERROR",
    },
    { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
  );
}
