"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import BrandLink from "../brand";
import { useDocumentStore } from "../document-store";

const DocumentEditor = dynamic(() => import("../document-editor"), {
  ssr: false,
  loading: () => <p className="editor-loading">Préparation de l’éditeur…</p>,
});

export default function EditorPage() {
  const router = useRouter();
  const { pages, notice, setNotice, removePage } = useDocumentStore();

  if (pages.length === 0) {
    return (
      <div className="site-shell editor-route">
        <header className="site-header">
          <div className="header-inner">
            <BrandLink />
          </div>
        </header>
        <main className="empty-editor">
          <h1>Aucun document ouvert</h1>
          <p>Ajoutez des photos, un PDF ou un DOCX pour commencer à éditer.</p>
          <Link className="empty-editor-link" href="/">
            Importer des documents
          </Link>
        </main>
      </div>
    );
  }

  return (
    <div className="site-shell editor-route">
      <header className="site-header">
        <div className="header-inner">
          <BrandLink />
          <Link
            className="resume-editor-link"
            href="/"
            onClick={() => setNotice("")}
          >
            Ajouter des pages
          </Link>
        </div>
      </header>
      <main className="editor-route-main">
        {notice && (
          <p className="file-error workspace-error" role="alert">
            {notice}
          </p>
        )}
        <DocumentEditor
          pages={pages}
          onDeletePage={removePage}
          onAddPages={() => {
            setNotice("");
            router.push("/");
          }}
        />
      </main>
    </div>
  );
}
