import { readFile, readdir } from 'node:fs/promises';
import ts from 'typescript';

const files = ['index.ts', 'App.tsx', ...(await readdir(new URL('../src/', import.meta.url))).filter(file => /\.tsx?$/.test(file)).map(file => `src/${file}`)];
let failed = false;
for (const file of files) {
  const source = await readFile(new URL(`../${file}`, import.meta.url), 'utf8');
  const result = ts.transpileModule(source, {
    fileName: file, reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX, strict: true },
  });
  const errors = (result.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error);
  for (const error of errors) console.error(`${file}: ${ts.flattenDiagnosticMessageText(error.messageText, '\n')}`);
  failed ||= errors.length > 0;
}
if (failed) process.exit(1);
console.log(`Native syntax checked: ${files.length} files. Full type checking requires installed Expo/React Native dependencies.`);
