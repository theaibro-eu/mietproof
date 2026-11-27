import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MietProof – Fair deposit settlement",
    short_name: "MietProof",
    description: "Document an Austrian apartment handover and deposit settlement.",
    start_url: "/",
    display: "standalone",
    background_color: "#f5f4ef",
    theme_color: "#245c4b",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
