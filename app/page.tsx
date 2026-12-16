"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CSSProperties } from "react";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import BrandLink from "./brand";
import { useDocumentStore } from "./document-store";
import { PwaInstallButton } from "./pwa-install-button";
import type { OcrPage } from "./document-store";

type OcrWorker = Awaited<ReturnType<typeof import("tesseract.js").createWorker>>;
const MAX_FILE_SIZE = 20 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 2800;
const DOCX_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

class ImageReadError extends Error {}
class DocxReadError extends Error {}

function isPdfFile(file: File) {
  return (
    file.type === "application/pdf" ||
    file.name.toLowerCase().endsWith(".pdf")
  );
}

function isDocxFile(file: File) {
  return (
    file.type === DOCX_MIME_TYPE ||
    file.name.toLowerCase().endsWith(".docx")
  );
}

function isImageFile(file: File) {
  return (
    file.type.startsWith("image/") ||
    /\.(jpe?g|png|webp|gif|bmp|tiff?|avif|heic|heif|svg)$/i.test(file.name)
  );
}

async function showScanCompleteNotification(body: string) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") {
    return;
  }

  try {
    const options: NotificationOptions = {
      body,
      icon: "/icons/scrap-192.png",
      tag: "scrap-scan-complete",
      data: { url: "/editor" },
    };

    if ("serviceWorker" in navigator) {
      const registration = await navigator.serviceWorker.ready;
      await registration.showNotification("Numérisation terminée", options);
    } else {
      new Notification("Numérisation terminée", options);
    }
  } catch (error) {
    console.error("Could not show the scan completion notification", error);
  }
}

async function imageToCanvas(file: File) {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new ImageReadError();
  }

  try {
    const scale = Math.min(
      1,
      MAX_IMAGE_DIMENSION / Math.max(bitmap.width, bitmap.height),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) throw new ImageReadError();
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let minX = canvas.width;
    let minY = canvas.height;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < canvas.height; y += 2) {
      for (let x = 0; x < canvas.width; x += 2) {
        const pixel = (y * canvas.width + x) * 4;
        const luminance =
          pixels[pixel] * 0.299 +
          pixels[pixel + 1] * 0.587 +
          pixels[pixel + 2] * 0.114;
        if (luminance < 242) {
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
        }
      }
    }

    const margin = Math.round(Math.min(canvas.width, canvas.height) * 0.035);
    const cropX = maxX < 0 ? 0 : Math.max(0, minX - margin);
    const cropY = maxY < 0 ? 0 : Math.max(0, minY - margin);
    const cropRight =
      maxX < 0 ? canvas.width : Math.min(canvas.width, maxX + margin + 1);
    const cropBottom =
      maxY < 0 ? canvas.height : Math.min(canvas.height, maxY + margin + 1);
    const processed = document.createElement("canvas");
    processed.width = cropRight - cropX;
    processed.height = cropBottom - cropY;
    const processedContext = processed.getContext("2d");
    if (!processedContext) throw new ImageReadError();
    processedContext.filter = "grayscale(1) contrast(1.15)";
    processedContext.drawImage(
      canvas,
      cropX,
      cropY,
      processed.width,
      processed.height,
      0,
      0,
      processed.width,
      processed.height,
    );
    canvas.width = 0;
    canvas.height = 0;
    return processed;
  } finally {
    bitmap.close();
  }
}

function QueueThumbnail({ file }: { file: File }) {
  const [source, setSource] = useState("");

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const timeout = window.setTimeout(() => setSource(url), 0);
    return () => {
      window.clearTimeout(timeout);
      URL.revokeObjectURL(url);
    };
  }, [file]);

  if (!source) return null;
  const style = { backgroundImage: `url("${source}")` } satisfies CSSProperties;
  return (
    <span
      className="file-preview"
      role="img"
      aria-label={`Aperçu de ${file.name}`}
      style={style}
    />
  );
}

function UploadIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
      <path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5" />
      <path d="M5 14v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" />
    </svg>
  );
}

function CameraIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
      <path d="M4 7h3l1.5-2h7L17 7h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

export default function Home() {
  const router = useRouter();
  const { pages, appendPages, setNotice, isHydrated } = useDocumentStore();
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraCapturedCount, setCameraCapturedCount] = useState(0);
  const [cameraReplaceIndex, setCameraReplaceIndex] = useState<number | null>(null);
  const [cameraLastAction, setCameraLastAction] = useState<"added" | "replaced">("added");
  const cameraRequest = useRef(0);
  const [fileError, setFileError] = useState("");
  const [ocrError, setOcrError] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStatus, setProcessingStatus] = useState("");
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (videoRef.current && cameraStream) {
      videoRef.current.srcObject = cameraStream;
    }

    return () => {
      cameraStream?.getTracks().forEach((track) => track.stop());
    };
  }, [cameraStream]);

  function selectFiles(files: FileList | File[] | null) {
    if (!files?.length) return;
    if (isProcessing) {
      setFileError("Attendez la fin de la numérisation pour ajouter des fichiers.");
      return;
    }
    const accepted: File[] = [];
    const rejected: string[] = [];

    for (const file of Array.from(files)) {
      if (!isPdfFile(file) && !isDocxFile(file) && !isImageFile(file)) {
        rejected.push(`${file.name} : format non pris en charge.`);
        continue;
      }
      if (file.size > MAX_FILE_SIZE) {
        rejected.push(`${file.name} : dépasse la limite de 20 Mo.`);
        continue;
      }
      accepted.push(file);
    }

    if (accepted.length > 0) {
      setSelectedFiles((current) => {
        const keys = new Set(
          current.map((file) => `${file.name}:${file.size}:${file.lastModified}`),
        );
        return [
          ...current,
          ...accepted.filter((file) => {
            const key = `${file.name}:${file.size}:${file.lastModified}`;
            if (keys.has(key)) return false;
            keys.add(key);
            return true;
          }),
        ];
      });
    }

    setFileError(rejected.join(" "));
    setOcrError("");
    setProcessingStatus("");
    setProgress(0);
  }

  async function openCamera(replaceIndex: number | null = null) {
    const requestId = ++cameraRequest.current;
    setCameraOpen(true);
    setCameraError("");
    setCameraCapturedCount(0);
    setCameraReplaceIndex(replaceIndex);
    setCameraLastAction("added");

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("L’accès à l’appareil photo n’est pas disponible dans ce navigateur.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" } },
      });
      if (requestId !== cameraRequest.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      setCameraStream(stream);
    } catch (error) {
      if (requestId !== cameraRequest.current) return;
      const name = error instanceof DOMException ? error.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") {
        setCameraError("Autorisez l’accès à l’appareil photo dans les réglages du navigateur.");
      } else if (name === "NotFoundError") {
        setCameraError("Aucun appareil photo n’a été détecté.");
      } else if (name === "NotReadableError") {
        setCameraError("L’appareil photo est déjà utilisé par une autre application.");
      } else {
        setCameraError("Impossible d’ouvrir l’appareil photo. Vérifiez ses réglages et réessayez.");
      }
    }
  }

  function closeCamera() {
    cameraRequest.current += 1;
    setCameraStream(null);
    setCameraOpen(false);
    setCameraError("");
    setCameraCapturedCount(0);
    setCameraReplaceIndex(null);
  }

  function capturePhoto() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError("L’image n’est pas encore prête. Patientez un instant puis réessayez.");
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      setCameraError("La photo n’a pas pu être préparée. Réessayez.");
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const requestId = cameraRequest.current;

    canvas.toBlob((blob) => {
      if (requestId !== cameraRequest.current) return;
      if (!blob) {
        setCameraError("La photo n’a pas pu être créée. Réessayez.");
        return;
      }
      if (blob.size > MAX_FILE_SIZE) {
        setCameraError("La photo dépasse 20 Mo. Réduisez la résolution et réessayez.");
        return;
      }

      const photo = new File([blob], `photo-${Date.now()}.jpg`, {
        type: "image/jpeg",
        lastModified: Date.now(),
      });
      const replaceIndex = cameraReplaceIndex;
      setSelectedFiles((current) => {
        if (replaceIndex !== null && current[replaceIndex]) {
          const next = [...current];
          next[replaceIndex] = photo;
          return next;
        }
        return [...current, photo];
      });
      setCameraLastAction(replaceIndex === null ? "added" : "replaced");
      setCameraReplaceIndex(null);
      setFileError("");
      setOcrError("");
      setProgress(0);
      setCameraCapturedCount((count) => count + 1);
    }, "image/jpeg", 0.92);
  }

  function moveSelectedFile(index: number, direction: -1 | 1) {
    setSelectedFiles((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  async function extractText() {
    if (!isHydrated || selectedFiles.length === 0 || isProcessing) return;

    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      try {
        await Notification.requestPermission();
      } catch (error) {
        console.error("Could not request notification permission", error);
      }
    }

    const files = selectedFiles;
    const batchId = crypto.randomUUID();
    setIsProcessing(true);
    setProcessingStatus("Préparation de l’extraction…");
    setProgress(0);
    setOcrError("");
    setNotice("");

    let worker: OcrWorker | null = null;
    let activeFileIndex = 0;
    let activePageNumber = 1;
    let activePageCount = 1;
    const extractedPages: OcrPage[] = [];
    const failedFiles: File[] = [];
    const errors: string[] = [];
    let noTextDetected = false;
    let workerPromise: Promise<OcrWorker> | null = null;

    async function getOcrWorker() {
      if (!workerPromise) {
        workerPromise = (async () => {
          const { createWorker } = await import("tesseract.js");
          return createWorker("fra+eng", 1, {
            logger: ({ status, progress: workerProgress }) => {
              if (status === "recognizing text") {
                setProcessingStatus(
                  `Document ${activeFileIndex + 1}/${files.length} · page ${activePageNumber}/${activePageCount}`,
                );
                setProgress(
                  Math.round(
                    ((activeFileIndex +
                      (activePageNumber - 1 + workerProgress) / activePageCount) /
                      files.length) *
                      100,
                  ),
                );
              } else if (status.includes("language")) {
                setProcessingStatus("Chargement des langues…");
              } else {
                setProcessingStatus("Chargement du moteur OCR…");
              }
            },
          });
        })();
      }
      worker = await workerPromise;
      return worker;
    }

    try {
      for (const [fileIndex, file] of files.entries()) {
        activeFileIndex = fileIndex;
        activePageNumber = 1;
        activePageCount = 1;
        let pdfDocument: PDFDocumentProxy | null = null;
        const filePages: OcrPage[] = [];

        try {
          if (isDocxFile(file)) {
            setProcessingStatus(`Lecture du document Word ${fileIndex + 1}/${files.length}…`);
            const mammoth = await import("mammoth");
            const { value } = await mammoth.extractRawText({
              arrayBuffer: await file.arrayBuffer(),
            });
            const text = value.trim();
            if (!text) {
              throw new DocxReadError("aucun texte lisible dans ce document Word.");
            }
            filePages.push({
              id: `batch-${batchId}-${fileIndex}-1`,
              filename: file.name,
              pageNumber: 1,
              text,
            });
            setProgress(Math.round(((fileIndex + 1) / files.length) * 100));
          } else {
            if (isPdfFile(file)) {
              setProcessingStatus(`Lecture du PDF ${fileIndex + 1}/${files.length}…`);
              const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
              pdfjs.GlobalWorkerOptions.workerSrc = new URL(
                "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
                import.meta.url,
              ).toString();
              pdfDocument = await pdfjs.getDocument({
                data: await file.arrayBuffer(),
              }).promise;
              activePageCount = pdfDocument.numPages;
            }

            for (
              activePageNumber = 1;
              activePageNumber <= activePageCount;
              activePageNumber += 1
            ) {
              let source: File | HTMLCanvasElement = file;
              let canvas: HTMLCanvasElement | null = null;
              let pdfPage: PDFPageProxy | null = null;
              try {
                if (pdfDocument) {
                  pdfPage = await pdfDocument.getPage(activePageNumber);
                }

                let recognizedText = "";
                if (pdfPage) {
                  const textContent = await pdfPage.getTextContent();
                  recognizedText = textContent.items
                    .map((item) => {
                      if (!("str" in item)) return "";
                      return `${item.str}${item.hasEOL ? "\n" : " "}`;
                    })
                    .join("")
                    .replace(/[ \t]+\n/g, "\n")
                    .replace(/ {2,}/g, " ")
                    .trim();
                }

                if (!recognizedText) {
                  if (pdfPage) {
                    const initialViewport = pdfPage.getViewport({ scale: 1 });
                    const scale = Math.min(2, 1600 / initialViewport.width);
                    const viewport = pdfPage.getViewport({ scale });
                    canvas = document.createElement("canvas");
                    canvas.width = Math.ceil(viewport.width);
                    canvas.height = Math.ceil(viewport.height);
                    await pdfPage.render({ canvas, viewport }).promise;
                    source = canvas;
                  } else {
                    canvas = await imageToCanvas(file);
                    source = canvas;
                  }

                  const ocrWorker = await getOcrWorker();
                  const { data } = await ocrWorker.recognize(
                    source,
                    {},
                    { blocks: true },
                  );
                  const text = data.text.trim();
                  const words =
                    data.blocks?.flatMap((block) =>
                      block.paragraphs.flatMap((paragraph) =>
                        paragraph.lines.flatMap((line) => line.words),
                      ),
                    ) ?? [];
                  const hasConfidentText = words.some((word) => {
                    const wordText = word.text.trim();
                    return (
                      word.confidence >= 40 &&
                      (/\p{L}[\p{L}\p{N}]|\p{N}[\p{L}\p{N}]/u.test(wordText) ||
                        (/^[\p{L}\p{N}]$/u.test(wordText) &&
                          word.confidence >= 80))
                    );
                  });
                  recognizedText = hasConfidentText ? text : "";
                }

                if (!recognizedText) {
                  noTextDetected = true;
                  errors.push(
                    `Aucun texte détecté dans ${file.name} (page ${activePageNumber}).`,
                  );
                } else {
                  filePages.push({
                    id: `batch-${batchId}-${fileIndex}-${activePageNumber}`,
                    filename: file.name,
                    pageNumber: activePageNumber,
                    text: recognizedText,
                  });
                }
              } finally {
                pdfPage?.cleanup();
                if (canvas) {
                  canvas.width = 0;
                  canvas.height = 0;
                }
              }

              setProgress(
                Math.round(
                  ((fileIndex + activePageNumber / activePageCount) / files.length) *
                    100,
                ),
              );
            }
          }

          extractedPages.push(...filePages);
        } catch (error) {
          console.error(`Document processing failed for ${file.name}`, error);
          failedFiles.push(file);
          const errorMessage =
            error instanceof DocxReadError
              ? error.message
              : isDocxFile(file)
                ? "document Word illisible ou endommagé."
                : error instanceof ImageReadError
                  ? "image illisible par ce navigateur."
                  : "l’extraction a échoué.";
          errors.push(`${file.name} : ${errorMessage}`);
        } finally {
          if (pdfDocument) {
            try {
              await pdfDocument.destroy();
            } catch (error) {
              console.error(`Could not release PDF ${file.name}`, error);
              errors.push(`${file.name} : le lecteur PDF n’a pas pu être libéré.`);
            }
          }
        }
      }

      setSelectedFiles(noTextDetected ? files : failedFiles);
      setProgress(100);
      if (noTextDetected) {
        setOcrError(
          `${errors.join(" ")} Reprenez la photo ou sélectionnez une autre image contenant du texte, puis relancez la numérisation.`,
        );
        setProcessingStatus("Aucun texte détecté. Reprenez la photo ou choisissez une autre image.");
      } else if (extractedPages.length === 0) {
        setOcrError(errors.join(" ") || "Aucune page n’a pu être extraite.");
        setProcessingStatus("Aucune page n’a pu être extraite.");
      } else {
        setProcessingStatus(
          `${extractedPages.length} page${extractedPages.length > 1 ? "s" : ""} prête${extractedPages.length > 1 ? "s" : ""} à corriger.`,
        );
      }
    } catch (error) {
      console.error("OCR extraction failed", error);
      setOcrError("Le moteur OCR n’a pas pu démarrer. Vérifiez votre connexion et réessayez.");
      setProcessingStatus("Extraction interrompue.");
    } finally {
      if (worker) {
        try {
          await worker.terminate();
        } catch (error) {
          console.error("Could not stop the OCR worker", error);
          errors.push("Le moteur OCR n’a pas pu être arrêté correctement.");
        }
      }
      setIsProcessing(false);
    }

    if (document.visibilityState === "hidden") {
      const notificationBody = noTextDetected
        ? "Aucun texte détecté. Reprenez la photo ou choisissez un autre fichier."
        : extractedPages.length > 0
          ? `${extractedPages.length} page${extractedPages.length > 1 ? "s" : ""} prête${extractedPages.length > 1 ? "s" : ""} à corriger.${errors.length > 0 ? " Certains fichiers n’ont pas pu être lus." : ""}`
          : "La numérisation est terminée, mais aucune page n’a pu être extraite.";
      await showScanCompleteNotification(notificationBody);
    }

    if (extractedPages.length > 0 && !noTextDetected) {
      appendPages(extractedPages);
      setNotice(errors.join(" "));
      router.push("/editor");
    }
  }

  return (
    <div className="site-shell landing-shell">
      <header className="site-header">
        <div className="header-inner">
          <BrandLink />
          <div className="header-actions">
            <PwaInstallButton />
            {pages.length > 0 && (
              <Link className="resume-editor-link" href="/editor">
                Reprendre l’édition{" "}
                <span className="resume-editor-count">{pages.length}</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="studio-main">
        <section className="hero-grid" aria-labelledby="page-title">
          <div className="hero-copy">
            <h1 id="page-title">
              Vos documents,
              <br />
              <em>prêts à être édités.</em>
            </h1>
            <p className="subtitle">
              Scrap extrait le texte des photos et PDF, et ouvre aussi vos DOCX dans l’éditeur.
            </p>
          </div>
          <svg
            className="landing-art"
            aria-hidden="true"
            viewBox="0 0 220 160"
            fill="none"
          >
            <path d="m22 34 6-10 6 10 11 2-8 8 2 11-11-5-9 5 2-11-8-8 11-2Z" fill="#F5C94F" stroke="#17243A" strokeWidth="3" strokeLinejoin="round" />
            <rect x="34" y="33" width="100" height="118" rx="13" fill="#9BC8FF" stroke="#17243A" strokeWidth="4" transform="rotate(-12 34 33)" />
            <rect x="71" y="18" width="100" height="118" rx="13" fill="#FF8067" stroke="#17243A" strokeWidth="4" transform="rotate(10 71 18)" />
            <rect x="59" y="23" width="103" height="122" rx="14" fill="#D8F56A" stroke="#17243A" strokeWidth="4" transform="rotate(-2 59 23)" />
            <path d="M81 57h59M81 71h43" stroke="#17243A" strokeWidth="4" strokeLinecap="round" />
            <circle cx="101" cy="93" r="3" fill="#17243A" />
            <circle cx="120" cy="93" r="3" fill="#17243A" />
            <path d="M101 106c5 7 14 7 19 0" stroke="#17243A" strokeWidth="3.5" strokeLinecap="round" />
            <path d="m184 103 5-9 5 9 10 2-7 7 1 10-9-5-9 5 2-10-7-7 9-2Z" fill="#DCD4FF" stroke="#17243A" strokeWidth="3" strokeLinejoin="round" />
          </svg>

          <section className="import-card" aria-labelledby="import-title">
            <div className="import-card-head">
              <div>
                <h2 id="import-title">Déposez vos documents</h2>
              </div>
              <span className="stack-illustration" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
            </div>
            <p className="import-description">
              Ajoutez plusieurs images, PDF ou DOCX pour les traiter ensemble. Scrap numérise les images et PDF, importe le texte Word, et optimise les photos avant l’OCR.
            </p>

            <div
              className={`drop-zone${isDragging ? " is-dragging" : ""}`}
              onDragEnter={(event) => {
                event.preventDefault();
                setIsDragging(true);
              }}
              onDragOver={(event) => event.preventDefault()}
              onDragLeave={(event) => {
                event.preventDefault();
                if (!event.currentTarget.contains(event.relatedTarget as Node)) {
                  setIsDragging(false);
                }
              }}
              onDrop={(event) => {
                event.preventDefault();
                setIsDragging(false);
                if (isProcessing) return;
                selectFiles(event.dataTransfer.files);
              }}
            >
              <input
                ref={inputRef}
                className="file-input"
                type="file"
                aria-label="Ajouter plusieurs images, PDF ou DOCX"
                disabled={isProcessing || !isHydrated}
                multiple
                accept={`image/*,application/pdf,.pdf,${DOCX_MIME_TYPE},.docx`}
                onChange={(event) => {
                  selectFiles(event.currentTarget.files);
                  event.currentTarget.value = "";
                }}
              />

              <div className="drop-art" aria-hidden="true">
                <UploadIcon />
                <span>+</span>
              </div>
              <div className="drop-copy">
                <strong>Déposez vos fichiers ici</strong>
                <span>Images, PDF ou DOCX · 20 Mo maximum par fichier</span>
              </div>
              <button
                type="button"
                className="browse-button"
                disabled={isProcessing || !isHydrated}
                onClick={() => inputRef.current?.click()}
              >
                Parcourir
              </button>
            </div>

            <div className="import-tools">
              <button
                type="button"
                className="camera-button"
                disabled={isProcessing || !isHydrated}
                onClick={() => openCamera()}
              >
                <CameraIcon />
                <span>Prendre une photo</span>
              </button>
              {selectedFiles.length > 0 && (
                <span className="queue-count">
                  {selectedFiles.length} fichier{selectedFiles.length > 1 ? "s" : ""} prêt{selectedFiles.length > 1 ? "s" : ""}
                </span>
              )}
            </div>

            {selectedFiles.length > 0 && (
              <ul className="file-queue" aria-label="Fichiers à traiter">
                {selectedFiles.map((file, index) => (
                  <li className="file-queue-item" key={`${file.name}-${file.lastModified}-${index}`}>
                    {isImageFile(file) ? (
                      <QueueThumbnail file={file} />
                    ) : (
                      <span className="file-type-mark" aria-hidden="true">
                        {isDocxFile(file) ? "DOCX" : "PDF"}
                      </span>
                    )}
                    <span className="queued-file-name" title={file.name}>{file.name}</span>
                    <span className="queued-file-size">{(file.size / (1024 * 1024)).toFixed(1)} Mo</span>
                    <div className="file-queue-actions">
                      {isImageFile(file) && (
                        <button
                          type="button"
                          className="retake-file"
                          aria-label={`Reprendre ${file.name} avec l’appareil photo`}
                          disabled={isProcessing}
                          onClick={() => openCamera(index)}
                        >
                          Reprendre
                        </button>
                      )}
                      <button
                        type="button"
                        className="move-file"
                        aria-label={`Déplacer ${file.name} vers le haut`}
                        title="Déplacer vers le haut"
                        disabled={isProcessing || index === 0}
                        onClick={() => moveSelectedFile(index, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="move-file"
                        aria-label={`Déplacer ${file.name} vers le bas`}
                        title="Déplacer vers le bas"
                        disabled={isProcessing || index === selectedFiles.length - 1}
                        onClick={() => moveSelectedFile(index, 1)}
                      >
                        ↓
                      </button>
                    </div>
                    <button
                      type="button"
                      className="remove-file"
                      aria-label={`Retirer ${file.name}`}
                      disabled={isProcessing}
                      onClick={() => {
                        setSelectedFiles((current) =>
                          current.filter((_, fileIndex) => fileIndex !== index),
                        );
                        setOcrError("");
                        setFileError("");
                      }}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {fileError && <p className="file-error" role="alert">{fileError}</p>}
            {ocrError && (
              <div className="file-error scan-error" role="alert">
                <span className="scan-error-icon" aria-hidden="true">!</span>
                <div className="scan-error-content">
                  <span>{ocrError}</span>
                  <div className="scan-error-actions">
                    <button
                      type="button"
                      onClick={() => inputRef.current?.click()}
                    >
                      Choisir un autre fichier
                    </button>
                    <button type="button" onClick={() => openCamera()}>
                      Prendre une nouvelle photo
                    </button>
                  </div>
                </div>
              </div>
            )}
            <button
              type="button"
              className="extract-button"
              onClick={extractText}
              disabled={!isHydrated || selectedFiles.length === 0 || isProcessing}
            >
              <span>{isProcessing ? "Numérisation en cours…" : "Commencer la numérisation"}</span>
            </button>
            <p className="notification-hint">
              Le navigateur peut demander l’autorisation de vous avertir si vous quittez cet onglet.
            </p>

            {isProcessing && (
              <div className="processing-progress" role="status" aria-live="polite">
                <span>{processingStatus}</span>
                <progress max={100} value={progress} aria-label="Progression de l’extraction" />
                <span className="progress-value">{progress}%</span>
              </div>
            )}
          </section>
        </section>

      </main>

      {cameraOpen && (
        <div className="camera-backdrop">
          <section
            className="camera-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="camera-title"
          >
            <div className="camera-dialog-header">
              <div>
                <h2 id="camera-title">
                  {cameraReplaceIndex === null ? "Scanner un document" : "Reprendre une photo"}
                </h2>
              </div>
              <button
                type="button"
                className="camera-close"
                onClick={closeCamera}
                aria-label="Fermer l’appareil photo"
              >
                ×
              </button>
            </div>
            {cameraStream ? (
              <video ref={videoRef} className="camera-preview" autoPlay muted playsInline />
            ) : (
              <div className="camera-placeholder" aria-live="polite">
                {cameraError ? "Aperçu indisponible" : "Ouverture de l’appareil photo…"}
              </div>
            )}
            {cameraCapturedCount > 0 && (
              <p className="camera-scan-count" role="status">
                {cameraLastAction === "replaced"
                  ? "Photo remplacée dans la pile."
                  : `${cameraCapturedCount} page${cameraCapturedCount > 1 ? "s" : ""} ajoutée${cameraCapturedCount > 1 ? "s" : ""} à la pile.`}
              </p>
            )}
            {cameraError && (
              <p className="camera-error" role="alert">{cameraError}</p>
            )}
            <div className="camera-actions">
              <button
                type="button"
                className={`camera-cancel${cameraCapturedCount > 0 ? " camera-finish" : ""}`}
                onClick={closeCamera}
              >
                {cameraCapturedCount > 0 ? "Terminer le scan" : "Annuler"}
              </button>
              {cameraError && !cameraStream ? (
                <button
                  type="button"
                  className="camera-capture"
                  onClick={() => openCamera(cameraReplaceIndex)}
                >
                  Réessayer
                </button>
              ) : (
                <button
                  type="button"
                  className="camera-capture"
                  onClick={capturePhoto}
                  disabled={!cameraStream}
                >
                  <CameraIcon />
                  {cameraReplaceIndex === null ? "Capturer une page" : "Remplacer la photo"}
                </button>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
