import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Pak British Group TMS", template: "%s · Pak British Group TMS" },
  description: "Task, HR and employee management for the Pak British Group.",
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
