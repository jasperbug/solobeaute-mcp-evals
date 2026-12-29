import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SoloBeauté public assistant",
  description:
    "A rate-limited demo of an OpenAI Responses API assistant grounded in SoloBeauté's public MCP server.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <meta property="og:title" content="SoloBeauté public assistant" />
        <meta property="og:image" content="/og.jpg" />
        <meta property="og:image:type" content="image/jpeg" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
      </head>
      <body>{children}</body>
    </html>
  );
}
