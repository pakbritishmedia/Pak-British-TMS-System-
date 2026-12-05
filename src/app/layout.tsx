import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Pak British Portal", template: "%s · Pak British Portal" },
  description: "Task, HR and employee management for Pak British Educational Services.",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Pak British", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
