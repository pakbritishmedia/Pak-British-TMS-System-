import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Pak British Portal", template: "%s · Pak British Portal" },
  description: "Task, HR and employee management for Pak British Educational Services.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#141416",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
