import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Nunito } from "next/font/google";
import { XpLayer } from "@/components/Celebrate";
import "./globals.css";

const nunito = Nunito({ variable: "--font-nunito", subsets: ["latin"], weight: ["500", "600", "700", "800", "900"] });

const display = Bricolage_Grotesque({ variable: "--font-display-grotesque", subsets: ["latin"], weight: ["600", "700", "800"] });

export const metadata: Metadata = {
  title: "Turnu · estudar Enfermagem sem drama",
  description: "O teu companheiro de estudo para Enfermagem: tutor com fontes, cálculos, cartas, simulados e casos clínicos.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f2ea" },
    { media: "(prefers-color-scheme: dark)", color: "#17161a" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-PT" data-theme="light" className={`${nunito.variable} ${display.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        {children}
        <XpLayer />
      </body>
    </html>
  );
}
