import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Scrap — éditeur de documents",
    short_name: "Scrap",
    description:
      "Transformez des photos et PDF en texte, puis corrigez-les dans un éditeur.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#fff8e8",
    theme_color: "#fff8e8",
    categories: ["productivity", "utilities"],
    icons: [
      {
        src: "/icons/scrap-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/scrap-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
