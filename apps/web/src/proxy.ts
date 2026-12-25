import { NextResponse, type NextRequest } from "next/server";

/** SAMPLE BRANCH ONLY: the sample holds the agent page, so every other page goes there. */
export default function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (/^\/trips\/(japan|portugal)\/agent(\/|$)/.test(pathname)) return NextResponse.next();
  const trip = /^\/trips\/(japan|portugal)(\/|$)/.exec(pathname)?.[1] ?? "japan";
  return NextResponse.redirect(new URL(`/trips/${trip}/agent`, req.url));
}

export const config = {
  matcher: ["/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)"],
};
