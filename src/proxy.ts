import { NextResponse, type NextRequest } from "next/server";

import { withoutWww } from "@/lib/auth/site-origin";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  // One address for the whole site: www.archgit.com moves to archgit.com, so
  // sign-in always starts and finishes in the same place.
  const bare = withoutWww(request.headers.get("host"));
  if (bare) {
    const target = request.nextUrl.clone();
    target.host = bare;
    target.port = "";
    return NextResponse.redirect(target, 308);
  }
  return updateSession(request);
}

export const config = {
  matcher: [
    // Everything except static assets and image optimisation.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|mp4|webm)$).*)",
  ],
};
