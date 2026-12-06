"use client";

import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";

export type OcrPage = {
  id: string;
  filename: string;
  pageNumber: number;
  text: string;
};

type DocumentStoreValue = {
  pages: OcrPage[];
  appendPages: (pages: OcrPage[]) => void;
  removePage: (pageId: string) => void;
  notice: string;
  setNotice: (notice: string) => void;
};

const DocumentStoreContext = createContext<DocumentStoreValue | null>(null);

export function DocumentProvider({ children }: { children: ReactNode }) {
  const [pages, setPages] = useState<OcrPage[]>([]);
  const [notice, setNotice] = useState("");

  return (
    <DocumentStoreContext.Provider
      value={{
        pages,
        appendPages: (newPages) => setPages((current) => [...current, ...newPages]),
        removePage: (pageId) =>
          setPages((current) => current.filter((page) => page.id !== pageId)),
        notice,
        setNotice,
      }}
    >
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
