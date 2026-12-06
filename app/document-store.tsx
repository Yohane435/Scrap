"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { JSONContent } from "@tiptap/core";
import type { ReactNode } from "react";

export type OcrPage = {
  id: string;
  filename: string;
  pageNumber: number;
  text: string;
  content?: JSONContent;
};

type DocumentStoreValue = {
  pages: OcrPage[];
  appendPages: (pages: OcrPage[]) => void;
  updatePage: (pageId: string, content: JSONContent, text: string) => void;
  removePage: (pageId: string) => void;
  notice: string;
  setNotice: (notice: string) => void;
  isHydrated: boolean;
  persistenceError: string;
};

const DocumentStoreContext = createContext<DocumentStoreValue | null>(null);
const STORAGE_KEY = "scrap.document.v1";

function isOcrPage(value: unknown): value is OcrPage {
  if (typeof value !== "object" || value === null) return false;
  const page = value as Partial<OcrPage>;
  return (
    typeof page.id === "string" &&
    typeof page.filename === "string" &&
    typeof page.pageNumber === "number" &&
    typeof page.text === "string" &&
    (page.content === undefined ||
      (typeof page.content === "object" && page.content !== null))
  );
}

function isSavedDocument(value: unknown): value is { version: 1; pages: OcrPage[] } {
  if (typeof value !== "object" || value === null) return false;
  const saved = value as { version?: unknown; pages?: unknown };
  return (
    saved.version === 1 &&
    Array.isArray(saved.pages) &&
    saved.pages.every(isOcrPage)
  );
}

export function DocumentProvider({ children }: { children: ReactNode }) {
  const [pages, setPages] = useState<OcrPage[]>([]);
  const [notice, setNotice] = useState("");
  const [isHydrated, setIsHydrated] = useState(false);
  const [persistenceError, setPersistenceError] = useState("");

  const appendPages = useCallback(
    (newPages: OcrPage[]) => setPages((current) => [...current, ...newPages]),
    [],
  );
  const updatePage = useCallback(
    (pageId: string, content: JSONContent, text: string) =>
      setPages((current) =>
        current.map((page) =>
          page.id === pageId ? { ...page, content, text } : page,
        ),
      ),
    [],
  );
  const removePage = useCallback(
    (pageId: string) =>
      setPages((current) => current.filter((page) => page.id !== pageId)),
    [],
  );

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed: unknown = JSON.parse(saved);
          if (!isSavedDocument(parsed)) {
            throw new Error("Stored document has an unsupported format.");
          }
          setPages(parsed.pages);
        }
      } catch (error) {
        console.error("Could not restore the saved document", error);
        setPersistenceError(
          "La sauvegarde locale n’a pas pu être lue. Vous pouvez importer un nouveau document.",
        );
      } finally {
        setIsHydrated(true);
      }
    }, 0);
    return () => window.clearTimeout(timeout);
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    const timeout = window.setTimeout(() => {
      try {
        window.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ version: 1, pages }),
        );
        setPersistenceError("");
      } catch (error) {
        console.error("Could not save the document locally", error);
        setPersistenceError(
          "La sauvegarde automatique a échoué. Téléchargez votre document pour ne pas perdre vos modifications.",
        );
      }
    }, 500);
    return () => window.clearTimeout(timeout);
  }, [isHydrated, pages]);

  useEffect(() => {
    if (!isHydrated) return;
    const saveBeforeExit = () => {
      try {
        window.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ version: 1, pages }),
        );
      } catch (error) {
        console.error("Could not save the document before leaving", error);
      }
    };
    window.addEventListener("pagehide", saveBeforeExit);
    return () => window.removeEventListener("pagehide", saveBeforeExit);
  }, [isHydrated, pages]);

  const value = useMemo(
    () => ({
      pages,
      appendPages,
      updatePage,
      removePage,
      notice,
      setNotice,
      isHydrated,
      persistenceError,
    }),
    [
      pages,
      appendPages,
      updatePage,
      removePage,
      notice,
      isHydrated,
      persistenceError,
    ],
  );

  return (
    <DocumentStoreContext.Provider value={value}>
      {children}
    </DocumentStoreContext.Provider>
  );
}

export function useDocumentStore() {
  const store = useContext(DocumentStoreContext);
  if (!store) {
    throw new Error("useDocumentStore must be used within a DocumentProvider.");
  }
  return store;
}
