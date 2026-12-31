import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Schibsted_Grotesk } from "next/font/google";
import { AppNav } from "@/components/app-nav";
import "./globals.css";

const schibsted = Schibsted_Grotesk({
  variable: "--font-schibsted",
  subsets: ["latin"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["500"],
});

export const metadata: Metadata = {
  title: "Estok",
  description: "Estoque, vendas e lucro para quem vive de compra e venda.",
};

export const viewport: Viewport = { viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${schibsted.variable} ${plexMono.variable} h-full scroll-pb-24 antialiased md:scroll-pb-0`}
    >
      {/* Com o menu presente (cookie de sessão) a lateral ocupa 15rem no desktop e a barra inferior 4rem no celular. */}
      <body className="flex min-h-full flex-col has-[[data-app-nav]]:pb-[calc(4rem+1px+env(safe-area-inset-bottom))] has-[[data-app-nav]]:md:pb-0 has-[[data-app-nav]]:md:pl-60">
        <AppNav />
        {children}
      </body>
    </html>
  );
}
