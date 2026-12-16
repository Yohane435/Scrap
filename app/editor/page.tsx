"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import BrandLink from "../brand";
import { useDocumentStore } from "../document-store";
import { PwaInstallButton } from "../pwa-install-button";

const DocumentEditor = dynamic(() => import("../document-editor"), {
  ssr: false,
  loading: () => <p className="editor-loading">Préparation de l’éditeur…</p>,
});

export default function EditorPage() {
  const router = useRouter();
  const {
    pages,
    notice,
    setNotice,
    removePage,
    updatePage,
    isHydrated,
    persistenceError,
  } = useDocumentStore();

  if (!isHydrated || pages.length === 0) {
    return (
      <div className="site-shell editor-route">
        <header className="site-header">
          <div className="header-inner">
            <BrandLink />
            <PwaInstallButton />
          </div>
        </header>
        <main className="empty-editor">
          <h1>{isHydrated ? "Aucun document ouvert" : "Récupération du document…"}</h1>
          <p>
            {isHydrated
              ? "Ajoutez des photos, un PDF ou un DOCX pour commencer à éditer."
              : "Chargement de votre document sauvegardé sur cet appareil."}
          </p>
          {persistenceError && (
            <p className="autosave-error" role="alert">{persistenceError}</p>
          )}
          {isHydrated && (
            <Link className="empty-editor-link" href="/">
              Importer des documents
            </Link>
          )}
        </main>
      </div>
    );
  }

  return (
    <div className="site-shell editor-route">
      <header className="site-header">
        <div className="header-inner">
          <BrandLink />
          <div className="header-actions">
            <PwaInstallButton />
            <Link
              className="resume-editor-link"
              href="/"
              onClick={() => setNotice("")}
            >
              Ajouter des pages
            </Link>
          </div>
        </div>
      </header>
      <main className="editor-route-main">
        {notice && (
          <p className="file-error workspace-error" role="alert">
            {notice}
          </p>
        )}
        {persistenceError ? (
          <p className="autosave-error" role="alert">{persistenceError}</p>
        ) : (
          <p className="autosave-status" role="status">
            Votre document est sauvegardé automatiquement sur cet appareil.
          </p>
        )}
        <DocumentEditor
          pages={pages}
          onDeletePage={removePage}
          onUpdatePage={updatePage}
          onAddPages={() => {
            setNotice("");
            router.push("/");
          }}
        />
      </main>
    </div>
  );
}
