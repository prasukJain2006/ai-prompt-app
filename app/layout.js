import "./globals.css";

export const metadata = {
  title: "AI Prompt App — Ek word likho, poora prompt pao",
  description: "Sirf ek chhota idea likho (jaise 'website'), app khud saari requirements jodkar complete ready-to-paste prompt bana degi. Har baar naya, repeat nahi.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="hi">
      <body>{children}</body>
    </html>
  );
}
