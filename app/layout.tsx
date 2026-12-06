import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { DocumentProvider } from "./document-store";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const jetBrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  weight: ["500"],
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "scrap",
  description:
    "Transformez les photos et PDF en texte, et ouvrez vos DOCX dans un éditeur.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="fr"
      className={`${inter.variable} ${jetBrainsMono.variable}`}
      data-scroll-behavior="smooth"
    >
      <body>
        <DocumentProvider>{children}</DocumentProvider>
      </body>
    </html>
  );
}
