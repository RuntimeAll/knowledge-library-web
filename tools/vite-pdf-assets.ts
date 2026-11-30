import { createReadStream, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { Plugin } from "vite";
const require = createRequire(import.meta.url);
const packageRoot = path.dirname(require.resolve("pdfjs-dist/package.json"));
const { version } = JSON.parse(
  readFileSync(path.join(packageRoot, "package.json"), "utf8"),
) as { version: string };
const prefix = `pdfjs/${version}/`;
const files = new Map<string, string>();
for (const folder of ["cmaps", "standard_fonts", "wasm", "iccs"])
  for (const file of readdirSync(path.join(packageRoot, folder), {
    withFileTypes: true,
  }))
    if (file.isFile())
      files.set(
        `${folder}/${file.name}`,
        path.join(packageRoot, folder, file.name),
      );
files.set("LICENSE", path.join(packageRoot, "LICENSE"));
/** H5-only local fonts/decoders. App and mini-program bundles do not ship PDF.js. */
export function productPdfAssets(): Plugin {
  let base = "/";
  return {
    name: "product-library-pdf-assets",
    configResolved(config) {
      base = config.base;
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const pathname = new URL(request.url || "/", "http://localhost")
          .pathname;
        const route = `${base}${prefix}`;
        if (!pathname.startsWith(route)) return next();
        const file = files.get(pathname.slice(route.length));
        if (!file) {
          response.statusCode = 404;
          response.end();
          return;
        }
        const types: Record<string, string> = {
          ".wasm": "application/wasm",
          ".ttf": "font/ttf",
        };
        response.setHeader(
          "Content-Type",
          types[path.extname(file)] || "application/octet-stream",
        );
        createReadStream(file)
          .on("error", () => response.destroy())
          .pipe(response);
      });
    },
    generateBundle() {
      for (const [name, file] of files)
        this.emitFile({
          type: "asset",
          fileName: prefix + name,
          source: readFileSync(file),
        });
    },
  };
}
