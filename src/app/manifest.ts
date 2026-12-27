import type { MetadataRoute } from "next";

/**
 * Lets a coach put the application on the home screen of a phone. It keeps the
 * button to go back, and it still needs a connection.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MJ Impact360",
    short_name: "Impact360",
    description: "Community Programme Monitoring and Evaluation. Pemantauan dan Penilaian Program Komuniti.",
    start_url: "/",
    scope: "/",
    display: "minimal-ui",
    theme_color: "#12294a",
    background_color: "#ffffff",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
