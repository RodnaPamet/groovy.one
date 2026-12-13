import type { Metadata, Viewport } from "next";
import Providers from "./Providers";
import "./globals.css";
import "./workspace.css";

export const viewport: Viewport = { viewportFit: "cover" };

export const metadata: Metadata = {
  title: "Groovy.one • Agency CRM",
  description: "Contacts, opportunities and creative work for your agency.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <body>
        <script
          dangerouslySetInnerHTML={{
            __html: `try { if (localStorage.getItem('groovy.theme') === 'dark') document.documentElement.dataset.theme = 'dark' } catch {}`,
          }}
        />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
