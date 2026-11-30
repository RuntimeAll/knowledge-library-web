export interface PdfCanvasSurface {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
}
/** uni-app rewrites template <canvas> to uni-canvas, so PDF.js needs a DOM-created canvas. */
export function mountPdfCanvas(host: HTMLElement): PdfCanvasSurface {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { alpha: false });
  if (!context) throw new Error("PDF_CANVAS_2D_UNAVAILABLE");
  host.replaceChildren(canvas);
  return { canvas, context };
}
export function pdfErrorDiagnostic(
  cause: unknown,
  phase: "load" | "render",
  canvas?: HTMLCanvasElement,
) {
  const error = cause instanceof Error ? cause : new Error("Unknown PDF error");
  return {
    phase,
    name: error.name,
    message: error.message
      .replace(/(?:blob:|https?:\/\/)[^\s"'<>]+/gi, "[resource]")
      .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
      .slice(0, 240),
    canvasTag: canvas?.tagName || "none",
    canvasWidth: canvas?.width || 0,
    canvasHeight: canvas?.height || 0,
  };
}
