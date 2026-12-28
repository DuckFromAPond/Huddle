import type { Metadata, Viewport } from "next";
import "./globals.css";
import { headers } from "next/headers";
import { ThemeProvider } from "@/components/ui/theme-provider";
import { SettingsProvider } from "@/components/settings/settings-dialog";
import { Bricolage_Grotesque, DM_Sans, Geist_Mono } from "next/font/google";

const bricolage = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"] });
const dmSans = DM_Sans({ variable: "--font-dm-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const viewport: Viewport = {
  colorScheme: "light dark",
};

const siteUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : "http://localhost:3000";
const description =
  "Local-first kanban boards that work offline, with end-to-end encrypted sharing.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "Huddle", template: "%s · Huddle" },
  description,
  openGraph: {
    type: "website",
    siteName: "Huddle",
    title: "Huddle",
    description,
    url: "/",
    images: [{ url: "/og.png", width: 1200, height: 600 }],
  },
  twitter: { card: "summary_large_image", images: ["/og.png"] },
  other: { "text-scale": "scale" },
  icons: { icon: "/logo.svg", apple: "/apple-icon.png" },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${dmSans.variable} ${bricolage.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ThemeProvider
          nonce={nonce}
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:shadow-md focus:-outline-offset-2"
          >
            Skip to content
          </a>

          <SettingsProvider>{children}</SettingsProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
