'use client';

import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface PdfCanvasViewerProps {
  fileUrl: string;
  pageNumber: number;
  onPageChange: (page: number) => void;
  onNumPagesDetected?: (numPages: number) => void;
  highlightExcerpt?: string;
}

export function PdfCanvasViewer({
  fileUrl,
  pageNumber,
  onPageChange,
  onNumPagesDetected,
  highlightExcerpt,
}: PdfCanvasViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pdfDoc, setPdfDoc] = useState<unknown>(null);
  const [numPages, setNumPages] = useState(1);
  const [scale, setScale] = useState(1.2);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pageMatchedExcerpt, setPageMatchedExcerpt] = useState(false);

  // Load PDF binary securely using session cookies
  useEffect(() => {
    let cancelled = false;
    let loadedDoc: { destroy: () => Promise<void> } | null = null;

    async function loadPdf() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(fileUrl, { credentials: 'include' });
        if (!res.ok) {
          throw new Error(`Failed to fetch PDF (${res.status})`);
        }
        const arrayBuffer = await res.arrayBuffer();

        const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

        const task = pdfjs.getDocument({
          data: new Uint8Array(arrayBuffer),
        });
        const doc = await task.promise;
        if (cancelled) {
          await doc.destroy();
          return;
        }
        loadedDoc = doc;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        onNumPagesDetected?.(doc.numPages);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Unable to render PDF preview'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadPdf();

    return () => {
      cancelled = true;
      if (loadedDoc) {
        void loadedDoc.destroy();
      }
    };
  }, [fileUrl, onNumPagesDetected]);

  // Render active page onto high-DPI canvas and check excerpt match
  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    async function renderPage() {
      const doc = pdfDoc as {
        numPages: number;
        getPage: (n: number) => Promise<{
          getViewport: (opts: { scale: number }) => {
            width: number;
            height: number;
          };
          render: (opts: {
            canvasContext: CanvasRenderingContext2D;
            viewport: { width: number; height: number };
            transform?: number[];
          }) => { cancel: () => void; promise: Promise<void> };
          getTextContent: () => Promise<{
            items: Array<{ str?: string }>;
          }>;
        }>;
      };

      const safePage = Math.max(1, Math.min(pageNumber, doc.numPages));
      const page = await doc.getPage(safePage);
      if (cancelled) return;

      const viewport = page.getViewport({ scale });
      const canvas = canvasRef.current;
      if (!canvas) return;
      const context = canvas.getContext('2d');
      if (!context) return;

      const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;

      renderTask = page.render({
        canvasContext: context,
        viewport,
        transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
      });

      try {
        await renderTask.promise;
      } catch {
        // Ignore cancelled render tasks during rapid zoom/page flips
      }

      if (!cancelled && highlightExcerpt) {
        try {
          const textContent = await page.getTextContent();
          const pageText = textContent.items
            .map((i) => i.str ?? '')
            .join(' ')
            .toLowerCase()
            .replace(/\s+/g, ' ');
          const probe = highlightExcerpt
            .toLowerCase()
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 60);
          setPageMatchedExcerpt(probe.length >= 8 && pageText.includes(probe));
        } catch {
          setPageMatchedExcerpt(false);
        }
      } else {
        setPageMatchedExcerpt(false);
      }
    }

    void renderPage();

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, pageNumber, scale, highlightExcerpt]);

  if (loading) {
    return (
      <div className="h-[600px] flex items-center justify-center bg-white border border-[#E4EAE6] rounded-xl text-sm text-[#77837D]">
        Loading PDF viewer...
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800">
        {error}
      </div>
    );
  }

  return (
    <div className="bg-white border border-[#E4EAE6] rounded-xl overflow-hidden flex flex-col">
      {/* Toolbar */}
      <div className="px-4 py-2.5 border-b border-[#E4EAE6] bg-[#F7F9F7] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={pageNumber <= 1}
            onClick={() => onPageChange(Math.max(1, pageNumber - 1))}
            aria-label="Previous page"
            className="p-1.5 rounded border border-[#E4EAE6] bg-white disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="text-xs font-medium px-2">
            Page {pageNumber} of {numPages}
          </span>
          <button
            type="button"
            disabled={pageNumber >= numPages}
            onClick={() => onPageChange(Math.min(numPages, pageNumber + 1))}
            aria-label="Next page"
            className="p-1.5 rounded border border-[#E4EAE6] bg-white disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          {highlightExcerpt && pageMatchedExcerpt && (
            <span className="px-2.5 py-1 rounded bg-[#EBF2EE] text-[#073B2F] text-[11px] font-medium">
              Cited text verified on this page
            </span>
          )}
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.6, +(s - 0.15).toFixed(2)))}
            aria-label="Zoom out"
            className="p-1.5 rounded border border-[#E4EAE6] bg-white"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="text-xs text-[#77837D] w-12 text-center">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(2.4, +(s + 0.15).toFixed(2)))}
            aria-label="Zoom in"
            className="p-1.5 rounded border border-[#E4EAE6] bg-white"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Canvas Container */}
      <div className="p-6 bg-[#ECEFEF] overflow-auto max-h-[75vh] flex justify-center">
        <canvas
          ref={canvasRef}
          className="bg-white shadow-sm border border-[#D8E0DB]"
        />
      </div>
    </div>
  );
}
