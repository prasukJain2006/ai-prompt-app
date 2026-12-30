import "./globals.css";

export const metadata = {
  title: "AI Prompt App — Ek word likho, poora prompt pao",
  description: "Sirf ek chhota idea likho (jaise 'website'), app khud saari requirements jodkar complete ready-to-paste prompt bana degi. Har baar naya, repeat nahi.",
  appleWebApp: { capable: true, title: "AI Prompt", statusBarStyle: "default" },
};

export const viewport = { themeColor: "#ff4d00" };

export default function RootLayout({ children }) {
  return (
    <html lang="hi">
      <body>
        {children}
        <script
          dangerouslySetInnerHTML={{
            __html: "if('serviceWorker' in navigator){window.addEventListener('load',function(){navigator.serviceWorker.register('/sw.js').catch(function(){})})}",
          }}
        />
      </body>
    </html>
  );
}
