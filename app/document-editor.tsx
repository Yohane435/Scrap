"use client";

import { useEditor, EditorContent } from "@tiptap/react";
import type { Editor, JSONContent } from "@tiptap/core";
import { TableKit } from "@tiptap/extension-table";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import StarterKit from "@tiptap/starter-kit";
import type {
  Paragraph as DocxParagraph,
  Table as DocxTable,
  TextRun as DocxTextRun,
} from "docx";
import { useCallback, useEffect, useRef, useState } from "react";
import type { OcrPage } from "./document-store";

function textToContent(text: string): JSONContent {
  const paragraphs = text
    .replace(/\r\n?/g, "\n")
    .split(/\n{2,}/)
    .filter((paragraph) => paragraph.trim().length > 0)
    .map((paragraph) => ({
      type: "paragraph",
      content: paragraph.split("\n").flatMap((line, index) => [
        ...(index > 0 ? [{ type: "hardBreak" }] : []),
        ...(line ? [{ type: "text", text: line }] : []),
      ]),
    }));

  return {
    type: "doc",
    content: paragraphs.length > 0 ? paragraphs : [{ type: "paragraph" }],
  };
}

const editorExtensions = [
  StarterKit,
  TableKit,
  Highlight.configure({ multicolor: false }),
  TextAlign.configure({ types: ["heading", "paragraph"] }),
];

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function countWords(text: string) {
  const cleaned = text.trim();
  return cleaned ? cleaned.split(/\s+/).length : 0;
}

function withTimeout<T>(promise: Promise<T>, message: string, milliseconds = 8000) {
  return new Promise<T>((resolve, reject) => {
    const timeout = window.setTimeout(
      () => reject(new Error(message)),
      milliseconds,
    );
    promise.then(
      (value) => {
        window.clearTimeout(timeout);
        resolve(value);
      },
      (error: unknown) => {
        window.clearTimeout(timeout);
        reject(error);
      },
    );
  });
}

function EditorSheet({
  page,
  index,
  active,
  onReady,
  onActivate,
  onChange,
}: {
  page: OcrPage;
  index: number;
  active: boolean;
  onReady: (pageId: string, index: number, editor: Editor | null) => void;
  onActivate: (pageId: string, index: number, editor: Editor) => void;
  onChange: (pageId: string, index: number, editor: Editor) => void;
}) {
  const editor = useEditor({
    extensions: editorExtensions,
    content: page.content ?? textToContent(page.text),
    immediatelyRender: false,
    editorProps: {
      attributes: {
        "aria-label": `Feuille A4 ${index + 1} modifiable`,
        spellcheck: "true",
      },
    },
    onFocus: ({ editor: currentEditor }) => onActivate(page.id, index, currentEditor),
    onUpdate: ({ editor: currentEditor }) =>
      onChange(page.id, index, currentEditor),
  });

  useEffect(() => {
    if (!editor) return;
    onReady(page.id, index, editor);
    return () => onReady(page.id, index, null);
  }, [editor, index, onReady, page.id]);

  return (
    <article
      className={`sheet-frame${active ? " is-active" : ""}`}
      id={`sheet-${index}`}
      onMouseDown={() => {
        if (editor) onActivate(page.id, index, editor);
      }}
    >
      <div className="sheet-caption">
        <span className="sheet-caption-number">{String(index + 1).padStart(2, "0")}</span>
        <span className="sheet-caption-name" title={page.filename}>{page.filename}</span>
        <span className="sheet-caption-source">PAGE {page.pageNumber}</span>
      </div>
      <div className="a4-sheet">
        <div className="paper-header">
          <span>SCRAP <b>·</b> ATELIER</span>
          <span>FEUILLE {String(index + 1).padStart(2, "0")}</span>
        </div>
        <div className="rich-editor">
          <EditorContent editor={editor} />
        </div>
        <div className="paper-footer">
          <span>{page.filename}</span>
          <span>{String(index + 1).padStart(2, "0")}</span>
        </div>
      </div>
    </article>
  );
}

export default function DocumentEditor({
  pages,
  onAddPages,
  onDeletePage,
  onUpdatePage,
}: {
  pages: OcrPage[];
  onAddPages: () => void;
  onDeletePage: (pageId: string) => void;
  onUpdatePage: (pageId: string, content: JSONContent, text: string) => void;
}) {
  const editorRefs = useRef(new Map<string, Editor>());
  const activePageId = useRef<string | null>(null);
  const previousPageCount = useRef(pages.length);
  const [activeIndex, setActiveIndex] = useState(0);
  const [activeEditor, setActiveEditor] = useState<Editor | null>(null);
  const [wordCount, setWordCount] = useState(0);
  const [characterCount, setCharacterCount] = useState(0);
  const [hasUnexportedChanges, setHasUnexportedChanges] = useState(false);
  const [busy, setBusy] = useState(false);
  const [exportStatus, setExportStatus] = useState("");
  const [exportError, setExportError] = useState("");
  const [showTableMenu, setShowTableMenu] = useState(false);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [copySucceeded, setCopySucceeded] = useState(false);

  const setStats = useCallback((editor: Editor) => {
    const text = editor.getText();
    setWordCount(countWords(text));
    setCharacterCount(text.length);
  }, []);

  const handleReady = useCallback(
    (pageId: string, index: number, editor: Editor | null) => {
      if (!editor) {
        editorRefs.current.delete(pageId);
        return;
      }
      editorRefs.current.set(pageId, editor);
      if (activePageId.current === pageId || (!activePageId.current && index === 0)) {
        activePageId.current = pageId;
        setActiveIndex(index);
        setActiveEditor(editor);
        setStats(editor);
      }
    },
    [setStats],
  );

  const handleActivate = useCallback(
    (pageId: string, index: number, editor: Editor) => {
      activePageId.current = pageId;
      setActiveIndex(index);
      setActiveEditor(editor);
      setStats(editor);
    },
    [setStats],
  );

  const handleChange = useCallback(
    (pageId: string, index: number, editor: Editor) => {
      setHasUnexportedChanges(true);
      setExportStatus("");
      setCopySucceeded(false);
      onUpdatePage(
        pageId,
        editor.getJSON(),
        editor.getText({ blockSeparator: "\n\n" }),
      );
      if (index === activeIndex) setStats(editor);
    },
    [activeIndex, onUpdatePage, setStats],
  );

  function handleDeletePage(pageId: string) {
    if (busy) return;

    const deletedIndex = pages.findIndex((page) => page.id === pageId);
    if (deletedIndex < 0) return;

    const remainingPages = pages.filter((page) => page.id !== pageId);
    const currentActivePageId = activePageId.current;
    let nextActiveIndex =
      currentActivePageId === pageId
        ? Math.min(deletedIndex, remainingPages.length - 1)
        : remainingPages.findIndex((page) => page.id === currentActivePageId);

    if (remainingPages.length > 0 && nextActiveIndex < 0) {
      nextActiveIndex = Math.min(activeIndex, remainingPages.length - 1);
    }

    const nextActivePage = remainingPages[nextActiveIndex];
    activePageId.current = nextActivePage?.id ?? null;
    setActiveIndex(nextActivePage ? nextActiveIndex : 0);

    const nextEditor = nextActivePage
      ? editorRefs.current.get(nextActivePage.id) ?? null
      : null;
    setActiveEditor(nextEditor);
    if (nextEditor) {
      setStats(nextEditor);
    } else {
      setWordCount(0);
      setCharacterCount(0);
    }

    setHasUnexportedChanges(true);
    setExportStatus("");
    setExportError("");
    setCopySucceeded(false);
    setDownloadMenuOpen(false);
    setShowTableMenu(false);
    onDeletePage(pageId);
  }

  useEffect(() => {
    if (pages.length !== previousPageCount.current) {
      if (pages.length > previousPageCount.current) {
        setHasUnexportedChanges(true);
      }
      previousPageCount.current = pages.length;
    }
  }, [pages.length]);

  function getPageJson(index: number) {
    const page = pages[index];
    return (
      editorRefs.current.get(page.id)?.getJSON() ??
      page.content ??
      textToContent(page.text)
    );
  }

  function getPageText(index: number) {
    const page = pages[index];
    return (
      editorRefs.current.get(page.id)?.getText({ blockSeparator: "\n\n" }) ??
      page.text
    );
  }

  function getCombinedText() {
    return pages
      .map((page, index) => {
        const source = pages.length > 1
          ? `${page.filename} — page ${page.pageNumber}\n`
          : "";
        return `${source}${getPageText(index)}`.trim();
      })
      .filter(Boolean)
      .join("\n\n");
  }

  async function copyDocument() {
    const clipboard = navigator.clipboard;
    const html = pages
      .map((page) => editorRefs.current.get(page.id)?.getHTML() ?? "")
      .join("<hr />");

    if (typeof ClipboardItem !== "undefined" && clipboard?.write) {
      try {
        await withTimeout(
          clipboard.write([
            new ClipboardItem({
              "text/html": new Blob([html], { type: "text/html" }),
              "text/plain": new Blob([getCombinedText()], { type: "text/plain" }),
            }),
          ]),
          "Rich clipboard access timed out.",
        );
        return "Document copié avec sa mise en forme.";
      } catch (error) {
        console.warn("Rich clipboard copy unavailable; trying plain text", error);
      }
    }

    if (!clipboard?.writeText) {
      throw new Error("The browser does not support clipboard access.");
    }

    await withTimeout(
      clipboard.writeText(getCombinedText()),
      "Clipboard text access timed out.",
    );
    return "Texte copié — la mise en forme n’est pas prise en charge.";
  }

  async function exportDocx() {
    const docx = await import("docx");
    const toRuns = (nodes: JSONContent[] = []): DocxTextRun[] =>
      nodes.flatMap((node) => {
        if (node.type === "text") {
          const marks = new Set(node.marks?.map((mark) => mark.type));
          return [
            new docx.TextRun({
              text: node.text ?? "",
              bold: marks.has("bold"),
              italics: marks.has("italic"),
              strike: marks.has("strike"),
              underline: marks.has("underline")
                ? { type: docx.UnderlineType.SINGLE }
                : undefined,
              highlight: marks.has("highlight")
                ? docx.HighlightColor.YELLOW
                : undefined,
            }),
          ];
        }
        if (node.type === "hardBreak") return [new docx.TextRun({ break: 1 })];
        return toRuns(node.content);
      });

    const toParagraph = (node: JSONContent, prefix = ""): DocxParagraph => {
      const level = Number(node.attrs?.level ?? 1);
      const heading =
        level === 1
          ? docx.HeadingLevel.HEADING_1
          : level === 2
            ? docx.HeadingLevel.HEADING_2
            : docx.HeadingLevel.HEADING_3;
      const alignment =
        node.attrs?.textAlign === "center"
          ? docx.AlignmentType.CENTER
          : node.attrs?.textAlign === "right"
            ? docx.AlignmentType.END
            : node.attrs?.textAlign === "justify"
              ? docx.AlignmentType.BOTH
              : undefined;

      return new docx.Paragraph({
        ...(node.type === "heading" ? { heading } : {}),
        ...(alignment ? { alignment } : {}),
        children: [
          ...(prefix ? [new docx.TextRun({ text: prefix })] : []),
          ...toRuns(node.content),
        ],
        spacing: { after: 160 },
      });
    };

    const toBlocks = (nodes: JSONContent[] = []): (DocxParagraph | DocxTable)[] =>
      nodes.flatMap((node) => {
        if (node.type === "bulletList" || node.type === "orderedList") {
          return (node.content ?? []).flatMap((item, index) =>
            (item.content ?? []).flatMap((child) => {
              if (child.type === "bulletList" || child.type === "orderedList") {
                return toBlocks([child]);
              }
              return [
                toParagraph(
                  child,
                  node.type === "bulletList" ? "• " : `${index + 1}. `,
                ),
              ];
            }),
          );
        }

        if (node.type === "table") {
          const rows = (node.content ?? []).map(
            (row) =>
              new docx.TableRow({
                children: (row.content ?? []).map(
                  (cell) =>
                    new docx.TableCell({
                      children: (cell.content ?? []).map((paragraph) =>
                        toParagraph(paragraph),
                      ),
                      ...(cell.type === "tableHeader"
                        ? { shading: { fill: "F2F1EB" } }
                        : {}),
                    }),
                ),
              }),
          );
          return [
            new docx.Table({
              rows,
              width: { size: 100, type: docx.WidthType.PERCENTAGE },
            }),
          ];
        }

        if (node.type === "horizontalRule") return [new docx.Paragraph("")];
        if (node.type === "blockquote") return toBlocks(node.content);
        return [toParagraph(node)];
      });

    const children: (DocxParagraph | DocxTable)[] = [];
    pages.forEach((_, index) => {
      if (index > 0) {
        children.push(new docx.Paragraph({ children: [new docx.PageBreak()] }));
      }
      children.push(...toBlocks(getPageJson(index).content));
    });

    const document = new docx.Document({
      sections: [{ children }],
    });
    downloadBlob(
      await docx.Packer.toBlob(document),
      `${pages.length > 1 ? "scrap-document" : pages[0].filename.replace(/\.[^.]+$/, "")}.docx`,
    );
  }

  async function exportPdf() {
    const [{ pdf }, { default: PdfDocument }] = await Promise.all([
      import("@react-pdf/renderer"),
      import("./pdf-document"),
    ]);
    const blob = await pdf(
      <PdfDocument pages={pages.map((_, index) => getPageJson(index))} />,
    ).toBlob();
    downloadBlob(
      blob,
      `${pages.length > 1 ? "scrap-document" : pages[0].filename.replace(/\.[^.]+$/, "")}.pdf`,
    );
  }

  async function runExport(
    action: () => Promise<void | string>,
    successMessage: string,
    onSuccess?: () => void,
  ) {
    if (busy) return;
    setBusy(true);
    setExportError("");
    setExportStatus("");
    setCopySucceeded(false);
    try {
      const result = await action();
      setExportStatus(result ?? successMessage);
      setHasUnexportedChanges(false);
      onSuccess?.();
    } catch (error) {
      console.error("Document export failed", error);
      setExportError("L’export a échoué. Vérifiez les permissions du navigateur et réessayez.");
    } finally {
      setBusy(false);
    }
  }

  const blockType = activeEditor?.isActive("heading", { level: 1 })
    ? "h1"
    : activeEditor?.isActive("heading", { level: 2 })
      ? "h2"
      : activeEditor?.isActive("heading", { level: 3 })
        ? "h3"
        : "paragraph";
  const textAlign =
    activeEditor?.getAttributes(activeEditor.isActive("heading") ? "heading" : "paragraph")
      .textAlign ?? "left";
  const docxBaseName =
    pages.length > 1
      ? "scrap-document"
      : pages[0].filename.replace(/\.[^.]+$/, "") || "document";

  return (
    <section className="editor-workspace" aria-labelledby="editor-title">
      <header className="editor-header">
        <div className="editor-title-group">
          <h1 id="editor-title">Votre document</h1>
          <p>{pages.length} feuille{pages.length > 1 ? "s" : ""} A4 · modifiez directement le texte</p>
        </div>
        <div
          className="export-actions"
          aria-label="Copier ou télécharger le document"
          onKeyDown={(event) => {
            if (event.key === "Escape") setDownloadMenuOpen(false);
          }}
        >
          <button
            type="button"
            className="export-button export-copy"
            disabled={busy}
            onClick={() =>
              runExport(
                copyDocument,
                "Document copié.",
                () => setCopySucceeded(true),
              )
            }
          >
            {copySucceeded ? "Copié !" : "Copier"}
          </button>
          <div className="download-options">
            <button
              type="button"
              className="export-button export-download"
              disabled={busy}
              aria-expanded={downloadMenuOpen}
              aria-controls="download-format-options"
              onClick={() => setDownloadMenuOpen((open) => !open)}
            >
              Télécharger <span aria-hidden="true">⌄</span>
            </button>
            <div
              className="download-menu"
              id="download-format-options"
              hidden={!downloadMenuOpen}
              aria-label="Choisir le format du téléchargement"
            >
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setDownloadMenuOpen(false);
                  runExport(async () => {
                    downloadBlob(
                      new Blob([getCombinedText()], { type: "text/plain;charset=utf-8" }),
                      `${docxBaseName}.txt`,
                    );
                  }, "Fichier TXT téléchargé.");
                }}
              >
                <span>Texte brut</span>
                <small>.TXT</small>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setDownloadMenuOpen(false);
                  runExport(exportPdf, "Fichier PDF téléchargé.");
                }}
              >
                <span>Document PDF</span>
                <small>.PDF</small>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setDownloadMenuOpen(false);
                  runExport(exportDocx, "Fichier DOCX téléchargé.");
                }}
              >
                <span>Document Word</span>
                <small>.DOCX</small>
              </button>
            </div>
          </div>
        </div>
      </header>

      <div className="editor-layout">
        <aside className="page-rail" aria-label="Navigation des feuilles">
          <div className="rail-heading">
            <span>FEUILLES</span>
            <b>{String(pages.length).padStart(2, "0")}</b>
          </div>
          <nav className="page-navigation">
            {pages.map((page, index) => (
              <div
                key={page.id}
                role="group"
                aria-label={`Feuille ${String(index + 1).padStart(2, "0")}`}
                className={`page-navigation-item${activeIndex === index ? " is-active" : ""}`}
              >
                <button
                  type="button"
                  className="page-navigation-select"
                  aria-current={activeIndex === index ? "page" : undefined}
                  onClick={() => {
                    const editor = editorRefs.current.get(page.id);
                    if (editor) {
                      handleActivate(page.id, index, editor);
                    } else {
                      activePageId.current = page.id;
                      setActiveIndex(index);
                      setActiveEditor(null);
                      setWordCount(0);
                      setCharacterCount(0);
                    }
                    document.getElementById(`sheet-${index}`)?.scrollIntoView({
                      behavior: "smooth",
                      block: "center",
                    });
                  }}
                >
                  <span className="page-thumbnail" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                    <span />
                    <b>{String(index + 1).padStart(2, "0")}</b>
                  </span>
                  <span className="page-navigation-caption">
                    <b>Feuille {String(index + 1).padStart(2, "0")}</b>
                    <small title={page.filename}>{page.filename}</small>
                  </span>
                </button>
                <button
                  type="button"
                  className="page-delete-button"
                  aria-label={`Supprimer la feuille ${String(index + 1).padStart(2, "0")}`}
                  title="Supprimer cette feuille"
                  disabled={busy}
                  onClick={() => handleDeletePage(page.id)}
                >
                  <span aria-hidden="true">×</span>
                </button>
              </div>
            ))}
          </nav>
          <button type="button" className="add-pages-button" onClick={onAddPages}>
            <span>+</span> Ajouter des pages
          </button>
        </aside>

        <div className="editor-main">
          <div className="editor-toolbar" role="toolbar" aria-label="Mise en forme du document">
            <div className="toolbar-group toolbar-history">
              <button
                type="button"
                className="toolbar-button"
                aria-label="Annuler"
                title="Annuler"
                disabled={!activeEditor || !activeEditor.can().chain().undo().run()}
                onClick={() => activeEditor?.chain().focus().undo().run()}
              >
                ↶
              </button>
              <button
                type="button"
                className="toolbar-button"
                aria-label="Rétablir"
                title="Rétablir"
                disabled={!activeEditor || !activeEditor.can().chain().redo().run()}
                onClick={() => activeEditor?.chain().focus().redo().run()}
              >
                ↷
              </button>
            </div>

            <span className="toolbar-divider" />
            <select
              className="format-select"
              aria-label="Style de paragraphe"
              disabled={!activeEditor}
              value={blockType}
              onChange={(event) => {
                if (!activeEditor) return;
                const value = event.currentTarget.value;
                if (value === "paragraph") activeEditor.chain().focus().setParagraph().run();
                else if (value === "h1") activeEditor.chain().focus().toggleHeading({ level: 1 }).run();
                else if (value === "h2") activeEditor.chain().focus().toggleHeading({ level: 2 }).run();
                else activeEditor.chain().focus().toggleHeading({ level: 3 }).run();
              }}
            >
              <option value="paragraph">Texte normal</option>
              <option value="h1">Titre 1</option>
              <option value="h2">Titre 2</option>
              <option value="h3">Titre 3</option>
            </select>

            <span className="toolbar-divider" />
            <div className="toolbar-group">
              <button
                type="button"
                className={`toolbar-button${activeEditor?.isActive("bold") ? " is-active" : ""}`}
                aria-label="Gras"
                aria-pressed={activeEditor?.isActive("bold") ?? false}
                title="Gras"
                disabled={!activeEditor}
                onClick={() => activeEditor?.chain().focus().toggleBold().run()}
              >
                <b>B</b>
              </button>
              <button
                type="button"
                className={`toolbar-button${activeEditor?.isActive("italic") ? " is-active" : ""}`}
                aria-label="Italique"
                aria-pressed={activeEditor?.isActive("italic") ?? false}
                title="Italique"
                disabled={!activeEditor}
                onClick={() => activeEditor?.chain().focus().toggleItalic().run()}
              >
                <i>I</i>
              </button>
              <button
                type="button"
                className={`toolbar-button${activeEditor?.isActive("underline") ? " is-active" : ""}`}
                aria-label="Souligné"
                aria-pressed={activeEditor?.isActive("underline") ?? false}
                title="Souligné"
                disabled={!activeEditor}
                onClick={() => activeEditor?.chain().focus().toggleUnderline().run()}
              >
                <u>U</u>
              </button>
              <button
                type="button"
                className={`toolbar-button${activeEditor?.isActive("strike") ? " is-active" : ""}`}
                aria-label="Barré"
                aria-pressed={activeEditor?.isActive("strike") ?? false}
                title="Barré"
                disabled={!activeEditor}
                onClick={() => activeEditor?.chain().focus().toggleStrike().run()}
              >
                <s>S</s>
              </button>
              <button
                type="button"
                className={`toolbar-button highlight-button${activeEditor?.isActive("highlight") ? " is-active" : ""}`}
                aria-label="Surligner"
                aria-pressed={activeEditor?.isActive("highlight") ?? false}
                title="Surligner"
                disabled={!activeEditor}
                onClick={() => activeEditor?.chain().focus().toggleHighlight().run()}
              >
                ▰
              </button>
              <button
                type="button"
                className="toolbar-button clear-format-button"
                aria-label="Effacer la mise en forme"
                title="Effacer la mise en forme"
                disabled={!activeEditor}
                onClick={() => activeEditor?.chain().focus().unsetAllMarks().clearNodes().run()}
              >
                Tx
              </button>
            </div>

            <span className="toolbar-divider" />
            <div className="toolbar-group">
              {(["left", "center", "right", "justify"] as const).map((alignment) => (
                <button
                  type="button"
                  key={alignment}
                  className={`toolbar-button align-button${textAlign === alignment ? " is-active" : ""}`}
                  aria-label={`Alignement ${alignment === "left" ? "à gauche" : alignment === "right" ? "à droite" : alignment === "center" ? "centré" : "justifié"}`}
                  aria-pressed={textAlign === alignment}
                  title={`Alignement ${alignment}`}
                  disabled={!activeEditor}
                  onClick={() => activeEditor?.chain().focus().setTextAlign(alignment).run()}
                >
                  {alignment === "left" ? "≡" : alignment === "center" ? "☰" : alignment === "right" ? "≡" : "▤"}
                </button>
              ))}
            </div>

            <span className="toolbar-divider" />
            <div className="toolbar-group">
              <button
                type="button"
                className={`toolbar-button${activeEditor?.isActive("bulletList") ? " is-active" : ""}`}
                aria-label="Liste à puces"
                aria-pressed={activeEditor?.isActive("bulletList") ?? false}
                title="Liste à puces"
                disabled={!activeEditor}
                onClick={() => activeEditor?.chain().focus().toggleBulletList().run()}
              >
                •≡
              </button>
              <button
                type="button"
                className={`toolbar-button${activeEditor?.isActive("orderedList") ? " is-active" : ""}`}
                aria-label="Liste numérotée"
                aria-pressed={activeEditor?.isActive("orderedList") ?? false}
                title="Liste numérotée"
                disabled={!activeEditor}
                onClick={() => activeEditor?.chain().focus().toggleOrderedList().run()}
              >
                1≡
              </button>
              <button
                type="button"
                className="toolbar-button"
                aria-label="Insérer une ligne de séparation"
                title="Insérer une ligne de séparation"
                disabled={!activeEditor}
                onClick={() => activeEditor?.chain().focus().setHorizontalRule().run()}
              >
                —
              </button>
              <div className="table-menu-wrap">
                <button
                  type="button"
                  className={`toolbar-button${showTableMenu ? " is-active" : ""}`}
                  aria-expanded={showTableMenu}
                  aria-label="Insérer un tableau"
                  title="Insérer un tableau"
                  disabled={!activeEditor}
                  onClick={() => setShowTableMenu((visible) => !visible)}
                >
                  ▦
                </button>
                {showTableMenu && (
                  <div className="table-menu">
                    <span>Insérer un tableau</span>
                    <button
                      type="button"
                      onClick={() => {
                        activeEditor?.chain().focus().insertTable({
                          rows: 3,
                          cols: 3,
                          withHeaderRow: true,
                        }).run();
                        setShowTableMenu(false);
                      }}
                    >
                      3 × 3 avec en-tête
                    </button>
                  </div>
                )}
              </div>
            </div>
            {activeEditor?.isActive("table") && (
              <>
                <span className="toolbar-divider" />
                <div className="toolbar-group table-edit-controls" aria-label="Modifier le tableau">
                  <button
                    type="button"
                    className="toolbar-button"
                    title="Ajouter une ligne"
                    aria-label="Ajouter une ligne"
                    onClick={() => activeEditor.chain().focus().addRowAfter().run()}
                  >
                    +L
                  </button>
                  <button
                    type="button"
                    className="toolbar-button"
                    title="Ajouter une colonne"
                    aria-label="Ajouter une colonne"
                    onClick={() => activeEditor.chain().focus().addColumnAfter().run()}
                  >
                    +C
                  </button>
                  <button
                    type="button"
                    className="toolbar-button"
                    title="Supprimer la ligne"
                    aria-label="Supprimer la ligne"
                    onClick={() => activeEditor.chain().focus().deleteRow().run()}
                  >
                    −L
                  </button>
                  <button
                    type="button"
                    className="toolbar-button"
                    title="Supprimer la colonne"
                    aria-label="Supprimer la colonne"
                    onClick={() => activeEditor.chain().focus().deleteColumn().run()}
                  >
                    −C
                  </button>
                  <button
                    type="button"
                    className="toolbar-button"
                    title="Supprimer le tableau"
                    aria-label="Supprimer le tableau"
                    onClick={() => activeEditor.chain().focus().deleteTable().run()}
                  >
                    ×T
                  </button>
                </div>
              </>
            )}
          </div>

          <div className="paper-stage">
            {pages.map((page, index) => (
              <EditorSheet
                key={page.id}
                page={page}
                index={index}
                active={activeIndex === index}
                onReady={handleReady}
                onActivate={handleActivate}
                onChange={handleChange}
              />
            ))}
          </div>
          <footer className="editor-statusbar">
            <span className={`status-ready${hasUnexportedChanges ? " is-dirty" : ""}`}>
              <i /> {hasUnexportedChanges ? "Modifications non exportées" : "Prêt à éditer"}
            </span>
            <span>Feuille {activeIndex + 1} / {pages.length}</span>
            <span>{wordCount} mot{wordCount === 1 ? "" : "s"}</span>
            <span>{characterCount} caractère{characterCount === 1 ? "" : "s"}</span>
          </footer>
          {exportError && <p className="export-error" role="alert">{exportError}</p>}
          {exportStatus && <p className="export-status" role="status">{exportStatus}</p>}
          {busy && <p className="export-status" role="status">Préparation de l’export…</p>}
        </div>
      </div>
    </section>
  );
}
