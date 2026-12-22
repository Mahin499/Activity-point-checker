import { NextResponse, type NextRequest } from "next/server";
import { configured } from "@/lib/config";

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const hasSession = !!request.cookies.get("pointup_appwrite")?.value;

  // Redirect unauthenticated visitors away from private routes immediately before SSR streaming
  if (configured && !hasSession && (path === "/" || path === "/faculty")) {
    const target = path === "/faculty" ? "/login?faculty=1" : "/login";
    const res = NextResponse.redirect(new URL(target, request.url));
    res.headers.set(
      "Cache-Control",
      "private, no-store, no-cache, must-revalidate, max-age=0",
    );
    res.headers.set("Pragma", "no-cache");
    res.headers.set("Expires", "0");
    return res;
  }

  const response = NextResponse.next({ request });
  response.headers.set(
    "Cache-Control",
    "private, no-store, no-cache, must-revalidate, max-age=0",
  );
  response.headers.set("Pragma", "no-cache");
  response.headers.set("Expires", "0");
  return response;
}

export const config = {
  matcher: ["/", "/login", "/faculty", "/api/:path*"],
};
