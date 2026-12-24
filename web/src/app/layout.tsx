import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "QueuePulse — Clinical & Service Queue Operations",
  description:
    "Live multi-counter queue orchestration, appointment slots, and real-time WebSocket wait tracking.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
