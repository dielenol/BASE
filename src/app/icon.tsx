import { ImageResponse } from "next/og";

export const size = { width: 512, height: 512 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    <div
      style={{
        alignItems: "center",
        background: "#171717",
        color: "#fafafa",
        display: "flex",
        fontSize: 186,
        fontWeight: 700,
        height: "100%",
        justifyContent: "center",
        letterSpacing: "-16px",
        width: "100%",
      }}
    >
      LO
    </div>,
    size,
  );
}
