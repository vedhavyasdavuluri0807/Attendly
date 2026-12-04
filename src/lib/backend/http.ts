import { NextResponse } from "next/server";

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
      { status: error.status }
    );
  }

  const message = error instanceof Error ? error.message : "Unexpected server error.";
  return NextResponse.json(
    {
      error: message,
      code: "INTERNAL_ERROR",
    },
    { status: 500 }
  );
}
