import { existsSync, readFileSync } from "node:fs";
import module from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

let registered = false;

export function registerTsLoader() {
  if (registered) return;
  registered = true;
  module.registerHooks({
    resolve(specifier, context, nextResolve) {
      if (
        (specifier.startsWith("./") || specifier.startsWith("../")) &&
        context.parentURL?.startsWith("file:")
      ) {
        const base = new URL(specifier, context.parentURL);
        for (const ext of [".ts", ".tsx", "/index.ts", "/index.tsx"]) {
          const candidate = new URL(base.href + ext);
          if (existsSync(fileURLToPath(candidate))) {
            return { url: candidate.href, shortCircuit: true };
          }
        }
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url.startsWith("file:") && (url.endsWith(".ts") || url.endsWith(".tsx"))) {
        const filePath = fileURLToPath(url);
        const source = readFileSync(filePath, "utf8");
        const out = ts.transpileModule(source, {
          fileName: filePath,
          compilerOptions: {
            module: ts.ModuleKind.ESNext,
            target: ts.ScriptTarget.ES2022,
            jsx: ts.JsxEmit.ReactJSX,
            esModuleInterop: true,
          },
        });
        return {
          format: "module",
          source: out.outputText,
          shortCircuit: true,
        };
      }
      return nextLoad(url, context);
    },
  });
}

export function repoUrl(relPath) {
  return pathToFileURL(fileURLToPath(new URL(`../${relPath}`, import.meta.url))).href;
}
