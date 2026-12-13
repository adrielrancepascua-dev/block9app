import { NextResponse } from "next/server";

const DEFAULT_SECTION_SECRET_CODE = "BLOCK9_2026";

/** Checks the class code before the app creates an Appwrite account. */
export async function POST(request: Request) {
  const expected = (process.env.SECTION_SECRET_CODE || DEFAULT_SECTION_SECRET_CODE).trim().toUpperCase();
  let secretCode = "";
  try {
    const body = (await request.json()) as { secretCode?: string };
    secretCode = body.secretCode?.trim().toUpperCase() || "";
  } catch {
    return NextResponse.json({ message: "Invalid request." }, { status: 400 });
  }
  if (!secretCode) return NextResponse.json({ message: "Enter the class code." }, { status: 400 });
  if (secretCode !== expected) return NextResponse.json({ message: "That class code isn't right." }, { status: 403 });
  return NextResponse.json({ ok: true });
}
