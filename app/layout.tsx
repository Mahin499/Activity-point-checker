import "./style.css";
import "@fontsource-variable/inter";
import type { Metadata, Viewport } from "next";
export const metadata: Metadata = {
  title: "PointUp KTU",
  description:
    "Track your KTU 2024 activity points and plan your next activity.",
  icons: { icon: "/mark.svg", apple: "/icon-192.png" },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#eef5ff",
};
export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
