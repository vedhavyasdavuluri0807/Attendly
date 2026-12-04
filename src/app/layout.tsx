import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Attendly — Smart Student Attendance & Campus Identity",
  description:
    "Track attendance effortlessly with your verified Attendly ID and official College Roll Number.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
