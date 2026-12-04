import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const MAX_EXTRACTED_CHARS = 25000;

export interface ExtractionResult {
  extractedText: string;
  truncated: boolean;
  supported: boolean;
  note?: string;
}

const TEXT_EXTENSIONS = new Set([
  ".txt",
  ".log",
  ".out",
  ".md",
  ".csv",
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

function truncateText(text: string): { text: string; truncated: boolean } {
  const normalized = text.replace(/\u0000/g, "").trim();
  if (normalized.length <= MAX_EXTRACTED_CHARS) {
    return { text: normalized, truncated: false };
  }
  return {
    text: normalized.slice(0, MAX_EXTRACTED_CHARS),
    truncated: true,
  };
}

export async function extractDocumentText(
  buffer: Buffer,
  fileName: string,
  mimeType: string
): Promise<ExtractionResult> {
  const ext = path.extname(fileName).toLowerCase();

  if (mimeType.startsWith("image/")) {
    return {
      extractedText: "",
      truncated: false,
      supported: true,
      note: "Image file stored in Supabase Storage.",
    };
  }

  try {
    if (ext === ".pdf" || mimeType === "application/pdf") {
      const pdfParse = require("pdf-parse") as (
        dataBuffer: Buffer
      ) => Promise<{ text?: string }>;
      const parsed = await pdfParse(buffer);
      const { text, truncated } = truncateText(parsed.text ?? "");
      return {
        extractedText: text,
        truncated,
        supported: true,
        note: text ? undefined : "PDF contained no extractable text.",
      };
    }

    if (
      ext === ".docx" ||
      mimeType ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) {
      const mammoth = require("mammoth") as {
        extractRawText: (input: { buffer: Buffer }) => Promise<{ value?: string }>;
      };
      const parsed = await mammoth.extractRawText({ buffer });
      const { text, truncated } = truncateText(parsed.value ?? "");
      return {
        extractedText: text,
        truncated,
        supported: true,
        note: text ? undefined : "DOCX contained no extractable text.",
      };
    }

    if (ext === ".doc" || mimeType === "application/msword") {
      return {
        extractedText: "",
        truncated: false,
        supported: false,
        note: "Legacy binary .doc text extraction is unavailable; stored file safely. Convert to .docx or .pdf for automatic text extraction.",
      };
    }

    if (
      ext === ".xlsx" ||
      ext === ".xls" ||
      mimeType ===
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
      mimeType === "application/vnd.ms-excel"
    ) {
      const xlsx = require("xlsx") as {
        read: (data: Buffer, opts: { type: "buffer" }) => {
          SheetNames: string[];
          Sheets: Record<string, unknown>;
        };
        utils: { sheet_to_csv: (sheet: unknown) => string };
      };
      const workbook = xlsx.read(buffer, { type: "buffer" });
      const combined = workbook.SheetNames.slice(0, 5)
        .map((sheetName) => {
          const csv = xlsx.utils.sheet_to_csv(workbook.Sheets[sheetName]);
          return `--- Sheet: ${sheetName} ---\n${csv}`;
        })
        .join("\n\n");
      const { text, truncated } = truncateText(combined);
      return {
        extractedText: text,
        truncated,
        supported: true,
      };
    }

    if (
      TEXT_EXTENSIONS.has(ext) ||
      mimeType.startsWith("text/") ||
      mimeType === "application/json" ||
      mimeType === "application/xml"
    ) {
      const { text, truncated } = truncateText(buffer.toString("utf8"));
      return {
        extractedText: text,
        truncated,
        supported: true,
      };
    }

    return {
      extractedText: "",
      truncated: false,
      supported: false,
      note: `Automatic text extraction is not supported for ${ext || mimeType}.`,
    };
  } catch (error) {
    console.error(`Failed to extract text from ${fileName}:`, error);
    return {
      extractedText: "",
      truncated: false,
      supported: false,
      note: "Text extraction failed for this document; the original file was preserved.",
    };
  }
}

