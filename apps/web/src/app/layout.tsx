import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { IndicateurActions } from "@/components/IndicateurActions";

// Inter (police variable, licence dans fonts/OFL.txt), servie depuis le dépôt :
// next/font/google téléchargeait la police à chaque build, qui échouait dès que
// Google Fonts répondait mal.
const inter = localFont({
  src: "./fonts/inter-latin.woff2",
  weight: "100 900",
  variable: "--font-inter",
});

// Latin étendu (ex. ɓ, ɗ, ŋ), chargé seulement si la page en contient. Sans
// police de repli ajustée : elle s'appliquerait à tous les caractères.
const interLatinExt = localFont({
  src: "./fonts/inter-latin-ext.woff2",
  weight: "100 900",
  variable: "--font-inter-latin-ext",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF",
    },
  ],
});

export const metadata: Metadata = {
  title: "ISSEG — Portail de gestion académique",
  description: "Institut Supérieur des Sciences de l'Éducation de Guinée",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={`${inter.variable} ${interLatinExt.variable}`}>
      <body className="bg-page font-sans text-navy antialiased">
        <IndicateurActions />
        {children}
      </body>
    </html>
  );
}
