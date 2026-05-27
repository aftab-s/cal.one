import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SingleCal — One timeline",
  description: "Calendars, tasks, and reminders from every provider. One unified timeline."
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="light">
      <body>{children}</body>
    </html>
  );
}
