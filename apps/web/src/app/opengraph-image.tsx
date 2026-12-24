import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "Gadaboo: plan a group trip together";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The picture a chat app shows beside a Gadaboo link: the welcome page's first screen, its words and its photo. */
export default async function OpengraphImage() {
  const photo = await readFile(join(process.cwd(), "public/photos/glenfinnan-train.jpg"), "base64");
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#ffc71f", color: "#0a0a0a" }}>
        <div style={{ display: "flex", justifyContent: "space-between", padding: "28px 40px 0", fontSize: 32, fontWeight: 700 }}>
          <div style={{ display: "flex" }}>Gadaboo</div>
          <div style={{ display: "flex", fontWeight: 400 }}>Free for the whole group</div>
        </div>
        <div style={{ display: "flex", padding: "14px 40px 26px", fontSize: 96, fontWeight: 700, lineHeight: 1, letterSpacing: -4, whiteSpace: "nowrap" }}>Plan a group trip together</div>
        <div style={{ display: "flex", position: "relative", width: 1200, flexGrow: 1, overflow: "hidden" }}>
          {/* 1200 by 898, slid up so the engine and its steam fill the space under the headline. */}
          <img src={`data:image/jpeg;base64,${photo}`} alt="" width={1200} height={898} style={{ position: "absolute", left: 0, bottom: -20 }} />
          <div style={{ display: "flex", position: "absolute", left: 0, bottom: 0, background: "#0a0a0a", color: "#ffffff", fontSize: 16, padding: "6px 10px" }}>
            Photo: Daniel Kraft, CC BY-SA 3.0
          </div>
        </div>
      </div>
    ),
    size,
  );
}
