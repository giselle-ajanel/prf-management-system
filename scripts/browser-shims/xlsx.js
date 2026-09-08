// The offline build never parses the workbook: its site and funding rows are baked in at build time, and
// the coding check is satisfied from those instead. This exists so the bundler has something to resolve.
export default async function readXlsxFile() {
  throw new Error("The offline demo does not read the workbook at runtime");
}
