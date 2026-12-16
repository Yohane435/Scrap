"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

function isBeforeInstallPromptEvent(
  event: Event,
): event is BeforeInstallPromptEvent {
  return "prompt" in event && "userChoice" in event;
}

function subscribeToDisplayMode(onChange: () => void) {
  const mediaQuery = window.matchMedia("(display-mode: standalone)");
  mediaQuery.addEventListener("change", onChange);
  return () => mediaQuery.removeEventListener("change", onChange);
}

function isStandaloneDisplayMode() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && navigator.standalone === true)
  );
}

export function PwaInstallButton() {
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [didInstall, setDidInstall] = useState(false);
  const [instructions, setInstructions] = useState("");
  const isDisplayModeInstalled = useSyncExternalStore(
    subscribeToDisplayMode,
    isStandaloneDisplayMode,
    () => false,
  );
  const isInstalled = didInstall || isDisplayModeInstalled;

  useEffect(() => {
    function handleBeforeInstallPrompt(event: Event) {
      if (!isBeforeInstallPromptEvent(event)) return;
      event.preventDefault();
      setInstallPrompt(event);
    }

    function handleAppInstalled() {
      setDidInstall(true);
      setInstallPrompt(null);
      setInstructions("");
    }

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt,
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  async function installApp() {
    setInstructions("");
    if (!installPrompt) {
      const isAppleMobile =
        /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      setInstructions(
        isAppleMobile
          ? "Pour installer Scrap, touchez Partager puis « Sur l’écran d’accueil »."
          : "Ouvrez le menu du navigateur et choisissez « Installer l’application » ou « Ajouter à l’écran d’accueil ».",
      );
      return;
    }

    try {
      await installPrompt.prompt();
      const { outcome } = await installPrompt.userChoice;
      setInstallPrompt(null);
      if (outcome === "accepted") setDidInstall(true);
    } catch (error) {
      console.error("Could not start the app installation prompt", error);
      setInstructions(
        "L’installation n’a pas pu être démarrée. Utilisez le menu du navigateur pour installer Scrap.",
      );
    }
  }

  if (isInstalled) return null;

  return (
    <div className="pwa-install-control">
      <button
        className="resume-editor-link pwa-install-button"
        type="button"
        onClick={installApp}
        aria-expanded={Boolean(instructions)}
      >
        <span className="install-full-label">Télécharger Scrap</span>
        <span className="install-short-label">Installer</span>
      </button>
      {instructions && (
        <p className="pwa-install-help" role="status">
          {instructions}
        </p>
      )}
    </div>
  );
}
