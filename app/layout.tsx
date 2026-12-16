import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { DocumentProvider } from "./document-store";
import { PwaRegistration } from "./pwa-registration";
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
  title: "Scrap",
  description:
    "Transformez les photos et PDF en texte, et ouvrez vos DOCX dans un éditeur.",
  appleWebApp: {
    capable: true,
    title: "Scrap",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: "#fff8e8",
  colorScheme: "light",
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
        <PwaRegistration />
      </body>
    </html>
  );
}
