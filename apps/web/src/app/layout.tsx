import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "ViralLens",
    template: "%s | ViralLens",
  },
  description:
    "Upload your documents, ask questions, and get accurate AI-powered answers backed by contextual search and source citations.",
  applicationName: "ViralLens",
  keywords: [
    "ViralLens",
    "AI document assistant",
    "PDF chat",
    "RAG",
    "document intelligence",
    "AI-powered search",
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
