import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "QueuePulse — Live Queue & Appointment Dashboard",
  description:
    "Staff & visitor web console for QueuePulse powered by Next.js, TypeScript, and FastAPI.",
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
