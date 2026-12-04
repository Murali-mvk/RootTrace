import multer from "multer";
import path from "node:path";

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".pdf",
  ".doc",
  ".docx",
  ".csv",
  ".xls",
  ".xlsx",
  ".txt",
  ".log",
  ".out",
  ".md",
  ".json",
  ".yaml",
  ".yml",
  ".env",
  ".toml",
  ".ini",
  ".conf",
  ".config",
  ".xml",
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".py",
  ".java",
  ".go",
  ".rs",
  ".sql",
  ".sh",
]);

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/csv",
  "application/csv",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
  "text/markdown",
  "application/json",
  "application/xml",
  "text/xml",
  "application/javascript",
  "text/javascript",
  "application/octet-stream",
]);

export function inferEvidenceType(
  fileName: string,
  mimeType: string
): "screenshot" | "code" | "terminal" | "log" | "configuration" | "other" {
  if (mimeType.startsWith("image/")) return "screenshot";
  const ext = path.extname(fileName).toLowerCase();
  if ([".log", ".txt", ".out"].includes(ext)) return "log";
  if ([".js", ".jsx", ".ts", ".tsx", ".py", ".java", ".go", ".rs", ".sql", ".sh"].includes(ext)) {
    return "code";
  }
  if ([".json", ".yaml", ".yml", ".env", ".toml", ".ini", ".conf", ".config", ".xml", ".csv"].includes(ext)) {
    return "configuration";
  }
  return "other";
}

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 10,
  },
  fileFilter: (_req, file, callback) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const mimeAllowed =
      ALLOWED_MIME_TYPES.has(file.mimetype) ||
      file.mimetype.startsWith("text/") ||
      file.mimetype.startsWith("image/");
    const extAllowed = ALLOWED_EXTENSIONS.has(ext);

    if (mimeAllowed || extAllowed) {
      callback(null, true);
    } else {
      callback(
        new Error(
          "Unsupported file type. Allowed: images, PDF, DOC/DOCX, CSV/Excel, logs, code, and text/config files."
        )
      );
    }
  },
});
