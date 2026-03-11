import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Pinterest Image Saver",
  description: "Save high-quality images from Pinterest with automatic naming",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}
