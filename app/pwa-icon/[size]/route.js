import { ImageResponse } from "next/og";

export async function GET(req, { params }) {
  const { size } = await params;
  const s = size === "512" ? 512 : 192;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#f4f1ea",
        }}
      >
        <div
          style={{
            width: "88%",
            height: "88%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "#ff4d00",
            border: `${Math.max(4, s / 16)}px solid #111111`,
            color: "#111111",
            fontSize: s * 0.42,
            fontWeight: 800,
            fontFamily: "monospace",
          }}
        >
          {">_"}
        </div>
      </div>
    ),
    { width: s, height: s }
  );
}
