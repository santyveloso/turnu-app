import { NextResponse, type NextRequest } from "next/server";

// Cheap gate only (cookie presence); pages still verify the session against the DB.
export function proxy(req: NextRequest) {
  if (!req.cookies.has("turnu_session") && !req.cookies.has("turnu_uid")) return NextResponse.redirect(new URL("/entrar", req.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!entrar|privacidade|termos|api|_next|favicon.ico|study/|.*\\.(?:png|svg|ico|webmanifest)).*)"],
};
