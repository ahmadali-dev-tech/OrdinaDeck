/**
 * Client-side file upload security validator & scanner.
 * Blocks dangerous extensions, double-extensions, disguised executables (magic-byte check),
 * XSS/script payloads, oversized files, and the standard EICAR antivirus test string.
 *
 * NOTE: Client-side checks cannot replace a server-side antivirus engine (e.g. ClamAV / VirusTotal).
 * For high-assurance malware scanning, also scan uploaded files via a server-side webhook or Edge Function.
 */

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_EXTENSIONS = new Set([
  "png", "jpg", "jpeg", "webp", "gif",
  "pdf", "txt", "csv",
  "doc", "docx", "xls", "xlsx", "ppt", "pptx",
  "zip",
]);

const BLOCKED_EXTENSIONS = new Set([
  "exe", "msi", "bat", "cmd", "ps1", "vbs", "vbe", "js", "mjs", "cjs", "jsx",
  "ts", "tsx", "sh", "bash", "scr", "pif", "com", "dll", "so", "dylib",
  "apk", "ipa", "dmg", "pkg", "deb", "rpm", "hta", "jar", "war", "php",
  "py", "rb", "pl", "reg", "lnk", "iso", "img", "svg", "html", "htm", "xhtml",
]);

const EICAR_MARKER = "EICAR-STANDARD-ANTIVIRUS-TEST-FILE";

export interface FileScanResult {
  safe: boolean;
  safeName: string;
  reason?: string;
}

function sanitizeFileName(name: string): string {
  const base = name.split(/[/\\]/).pop() || "file";
  return base.replace(/[^\w.\-() ]+/g, "_").replace(/^\.+/, "_").slice(0, 140) || "file";
}

function startsWithBytes(bytes: Uint8Array, sig: number[]): boolean {
  if (bytes.length < sig.length) return false;
  return sig.every((b, i) => bytes[i] === b);
}

export async function scanFileBeforeUpload(
  file: File,
  opts?: { maxBytes?: number; allowedExtensions?: Set<string> },
): Promise<FileScanResult> {
  const maxBytes = opts?.maxBytes ?? MAX_FILE_BYTES;
  const allowed = opts?.allowedExtensions ?? ALLOWED_EXTENSIONS;
  const safeName = sanitizeFileName(file.name);

  if (file.size === 0) {
    return { safe: false, safeName, reason: "Empty files cannot be uploaded." };
  }
  if (file.size > maxBytes) {
    const mb = (maxBytes / (1024 * 1024)).toFixed(0);
    return { safe: false, safeName, reason: `File is too large (max ${mb} MB allowed).` };
  }

  // Extract extension(s) and catch double-extension tricks like "invoice.pdf.exe"
  const parts = file.name.toLowerCase().split(".").filter(Boolean);
  if (parts.length < 2) {
    return { safe: false, safeName, reason: "File must have a valid extension (e.g. .pdf, .png, .docx)." };
  }
  const ext = parts[parts.length - 1];

  if (BLOCKED_EXTENSIONS.has(ext) || !allowed.has(ext)) {
    return { safe: false, safeName, reason: `File type ".${ext}" is blocked for security reasons.` };
  }

  // Check if any hidden inner extension is dangerous (e.g. "report.exe.pdf" or "photo.php.jpg")
  for (let i = 1; i < parts.length - 1; i++) {
    if (BLOCKED_EXTENSIONS.has(parts[i])) {
      return { safe: false, safeName, reason: `Suspicious double extension (".${parts[i]}.${ext}") blocked.` };
    }
  }

  // Read first 4 KB to inspect magic bytes & suspicious script/executable markers
  const sliceBuf = await file.slice(0, 4096).arrayBuffer();
  const bytes = new Uint8Array(sliceBuf);

  // Block Windows PE executable ("MZ")
  if (startsWithBytes(bytes, [0x4d, 0x5a])) {
    return { safe: false, safeName, reason: "Executable file signature detected (MZ). Upload blocked." };
  }
  // Block Linux ELF binary ("\x7FELF")
  if (startsWithBytes(bytes, [0x7f, 0x45, 0x4c, 0x46])) {
    return { safe: false, safeName, reason: "Binary executable signature detected (ELF). Upload blocked." };
  }
  // Block Mach-O binaries
  if (
    startsWithBytes(bytes, [0xfe, 0xed, 0xfa, 0xce]) ||
    startsWithBytes(bytes, [0xfe, 0xed, 0xfa, 0xcf]) ||
    startsWithBytes(bytes, [0xca, 0xfe, 0xba, 0xbe])
  ) {
    return { safe: false, safeName, reason: "Binary executable signature detected. Upload blocked." };
  }

  const headText = new TextDecoder("utf-8", { fatal: false }).decode(bytes);

  // Standard antivirus test signature check (EICAR)
  if (headText.includes(EICAR_MARKER)) {
    return { safe: false, safeName, reason: "Malicious test signature (EICAR) detected. Upload blocked." };
  }
  // Block shell scripts or disguised PHP/HTML/JS payloads
  if (headText.startsWith("#!") || /<\s*(script|iframe|object|embed)\b|<\?php/i.test(headText)) {
    return { safe: false, safeName, reason: "Active script or executable content detected. Upload blocked." };
  }

  // Verify magic bytes match claimed image / PDF / archive extension
  if (ext === "pdf" && !headText.startsWith("%PDF-")) {
    return { safe: false, safeName, reason: "File does not appear to be a valid PDF document." };
  }
  if (ext === "png" && !startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47])) {
    return { safe: false, safeName, reason: "File header does not match PNG image format." };
  }
  if ((ext === "jpg" || ext === "jpeg") && !startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
    return { safe: false, safeName, reason: "File header does not match JPEG image format." };
  }
  if (ext === "gif" && !headText.startsWith("GIF87a") && !headText.startsWith("GIF89a")) {
    return { safe: false, safeName, reason: "File header does not match GIF image format." };
  }
  if (
    ext === "webp" &&
    (!headText.startsWith("RIFF") || headText.slice(8, 12) !== "WEBP")
  ) {
    return { safe: false, safeName, reason: "File header does not match WebP image format." };
  }
  if (
    (ext === "zip" || ext === "docx" || ext === "xlsx" || ext === "pptx") &&
    !startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04]) &&
    !startsWithBytes(bytes, [0x50, 0x4b, 0x05, 0x06])
  ) {
    return { safe: false, safeName, reason: `File header does not match valid .${ext} archive format.` };
  }

  return { safe: true, safeName };
}
