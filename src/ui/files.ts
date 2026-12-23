// Export names use filesystem-safe UTC timestamps, sortable to the second.
export function exportName(prefix: string, ext: string): string {
  return `${prefix}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${ext}`;
}
// Hands the browser a file to save; the URL is released once the click has been dispatched.
export function downloadFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], {type}));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// Spreadsheets show a name that starts like a formula as text behind a leading apostrophe; numbers stay numbers.
const cell = (value: string | number) => (/^[=+\-@\t\r]/.test(String(value)) && Number.isNaN(Number(value)) ? `'${value}` : String(value));
export function csvLine(values: Array<string | number | null | undefined>): string {
  return values.map(value => (value == null ? '' : /[",\r\n]/.test(String(value)) ? '"' + cell(value).replace(/"/g, '""') + '"' : cell(value))).join(',');
}
