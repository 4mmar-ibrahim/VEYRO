import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "VEYRO — Vehicle Diagnostics & Care",
    short_name: "VEYRO",
    description:
      "Bilingual vehicle diagnostics, maintenance tracking, printable OBD-II reports, and verified workshop discovery.",
    id: "/en",
    start_url: "/en",
    related_applications: [{ platform: "webapp", url: "/manifest.webmanifest", id: "/en" }],
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    dir: "auto",
    lang: "en",
    theme_color: "#144d94",
    background_color: "#f5f7fa",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
