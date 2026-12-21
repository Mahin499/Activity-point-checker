import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PointUp KTU",
    short_name: "PointUp",
    start_url: "/",
    display: "standalone",
    background_color: "#f5f5f7",
    theme_color: "#007aff",
    icons: [192, 512].map((n) => ({
      src: "/icon-" + n + ".png",
      sizes: n + "x" + n,
      type: "image/png",
    })),
  };
}
