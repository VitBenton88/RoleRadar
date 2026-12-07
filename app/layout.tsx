import type { Metadata } from "next";
import { Suspense } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import { LiveUpdates } from "@/components/live-updates";
import { Nav } from "@/components/nav";
import { UndoProvider, UndoToast } from "@/components/undo-provider";
import { ThemeProvider } from "@/components/theme-provider";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "RoleRadar", template: "%s · RoleRadar" },
  description: "Find matching roles early: remote US or South Florida.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false} disableTransitionOnChange>
          <UndoProvider>
            <Nav />
            <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">{children}</main>
            {/* Bottom stack: the undo toast lowest (closest to hand), the "new jobs" bar above it. */}
            <div className="pointer-events-none fixed inset-x-0 bottom-6 z-30 flex flex-col-reverse items-center gap-2 px-4">
              <UndoToast />
              {/* usePathname and useSearchParams need a Suspense boundary under cacheComponents. */}
              <Suspense fallback={null}>
                <LiveUpdates />
              </Suspense>
            </div>
          </UndoProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
