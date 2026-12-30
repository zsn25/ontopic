import { ImageResponse } from "next/og";
import { NAME, TAGLINE } from "../lib/brand.ts";

// The picture shown when someone shares a link to the app.
export const alt = `${NAME}. ${TAGLINE}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  const pen = (background: string) => ({ background, color: "#170f2e", padding: "0 20px" });
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 80, background: "#5b23e0", color: "#fff" }}>
      <div style={{ display: "flex", fontSize: 44 }}>{NAME}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 28, fontSize: 96, lineHeight: 1.1 }}>
        <div style={{ display: "flex" }}>What's new in</div>
        <div style={{ display: "flex", gap: 24 }}><span style={pen("#ffcb3d")}>AI</span><span style={pen("#ff8371")}>climate</span><span style={pen("#43e2c2")}>cricket</span></div>
      </div>
    </div>,
    size,
  );
}
