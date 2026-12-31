import { demoCities } from "@/lib/public/places";

/** The cities the homepage's demo can deal ideas for. Made when the site is built. */
export const dynamic = "force-static";

export function GET() {
  return Response.json(demoCities());
}
