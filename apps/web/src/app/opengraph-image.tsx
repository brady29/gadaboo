import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "Gadaboo: plan a group trip together";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The picture a chat app shows beside a Gadaboo link: the welcome page's first screen, its words and its photo. */
export default async function OpengraphImage() {
  const photo = await readFile(join(process.cwd(), "public/photos/lisbon-funicular.jpg"), "base64");
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#ffc71f", color: "#0a0a0a" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 600, padding: "52px 40px 52px 56px" }}>
          <div style={{ display: "flex", fontSize: 40, fontWeight: 700 }}>Gadaboo</div>
          <div style={{ display: "flex", fontSize: 92, fontWeight: 700, lineHeight: 0.98, letterSpacing: -4 }}>Plan a group trip together.</div>
          <div style={{ display: "flex", fontSize: 32 }}>Free for the whole group.</div>
        </div>
        <div style={{ display: "flex", position: "relative", width: 600, height: 630, overflow: "hidden" }}>
          {/* 1024 by 683, scaled to the full height and slid along to the car. */}
          <img src={`data:image/jpeg;base64,${photo}`} alt="" width={945} height={630} style={{ position: "absolute", left: -250, top: 0 }} />
          <div style={{ display: "flex", position: "absolute", right: 0, bottom: 0, background: "#0a0a0a", color: "#ffffff", fontSize: 16, padding: "6px 10px" }}>Photo: Andrey Belenko, CC BY 2.0</div>
        </div>
      </div>
    ),
    size,
  );
}
