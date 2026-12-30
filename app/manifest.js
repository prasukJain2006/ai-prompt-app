export default function manifest() {
  return {
    name: "AI Prompt App — Ek word likho, poora prompt pao",
    short_name: "AI Prompt",
    description: "Sirf ek chhota idea likho, complete ready-to-paste prompt pao. Har baar naya, repeat nahi.",
    start_url: "/",
    display: "standalone",
    background_color: "#f4f1ea",
    theme_color: "#ff4d00",
    icons: [
      { src: "/pwa-icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa-icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa-icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
