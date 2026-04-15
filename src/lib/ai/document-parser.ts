import fs from "fs/promises";
import path from "path";

const MAX_CHARS = 50_000;

/**
 * Extracts plain text from a file based on its MIME type.
 * Supports PDF (via pdf-parse if installed), DOCX (basic extraction), and TXT.
 */
export async function extractTextFromFile(filePath: string, mimeType: string): Promise<string> {
  const ext = path.extname(filePath).toLowerCase();

  try {
    if (mimeType === "text/plain" || ext === ".txt") {
      const text = await fs.readFile(filePath, "utf-8");
      return truncate(text);
    }

    if (mimeType === "application/pdf" || ext === ".pdf") {
      return await extractPdf(filePath);
    }

    if (
      mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
      ext === ".docx"
    ) {
      return await extractDocx(filePath);
    }

    throw new Error(`Unsupported file type: ${mimeType}`);
  } catch (err) {
    throw new Error(`Failed to extract text: ${String(err)}`);
  }
}

async function extractPdf(filePath: string): Promise<string> {
  try {
    // Attempt to use pdf-parse if available
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pdfParse = require("pdf-parse") as (buffer: Buffer) => Promise<{ text: string }>;
    const buffer = await fs.readFile(filePath);
    const result = await pdfParse(buffer);
    return truncate(result.text);
  } catch (err: unknown) {
    // If pdf-parse is not installed, fall through to raw buffer text fallback
    const isModuleNotFound =
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as NodeJS.ErrnoException).code === "MODULE_NOT_FOUND";

    if (isModuleNotFound) {
      // Basic fallback: read buffer and extract printable ASCII
      const buffer = await fs.readFile(filePath);
      const raw = buffer.toString("latin1");
      // Extract sequences of printable characters (length >= 4)
      const matches = raw.match(/[\x20-\x7E\r\n\t]{4,}/g) ?? [];
      const text = matches.join(" ").replace(/\s{3,}/g, "\n\n").trim();
      return truncate(
        text ||
          "[PDF text could not be extracted. Install pdf-parse for full PDF support: npm install pdf-parse]"
      );
    }

    throw err;
  }
}

async function extractDocx(filePath: string): Promise<string> {
  // Basic DOCX extraction: unzip and read word/document.xml, strip XML tags
  try {
    // Use Node's built-in zlib / buffer without external deps
    // DOCX is a ZIP file; we manually locate the XML content
    const buffer = await fs.readFile(filePath);

    // Look for the word/document.xml section by scanning the ZIP local file headers
    // ZIP local file header signature: 0x04034b50
    const SIG = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
    let text = "";
    let offset = 0;

    while (offset < buffer.length - 30) {
      const idx = buffer.indexOf(SIG, offset);
      if (idx === -1) break;

      // Read filename length and extra field length from local file header
      const fnLen = buffer.readUInt16LE(idx + 26);
      const exLen = buffer.readUInt16LE(idx + 28);
      const dataStart = idx + 30 + fnLen + exLen;
      const filename = buffer.slice(idx + 30, idx + 30 + fnLen).toString("utf-8");

      if (filename === "word/document.xml") {
        // Compressed size
        const compSize = buffer.readUInt32LE(idx + 18);
        const method = buffer.readUInt16LE(idx + 8); // 0 = stored, 8 = deflate
        let xmlBuffer: Buffer;

        if (method === 0) {
          xmlBuffer = buffer.slice(dataStart, dataStart + compSize);
        } else {
          // Inflate the deflate stream
          const { inflateRaw } = await import("zlib");
          const compressed = buffer.slice(dataStart, dataStart + compSize);
          xmlBuffer = await new Promise<Buffer>((resolve, reject) => {
            inflateRaw(compressed, (err, result) => {
              if (err) reject(err);
              else resolve(result);
            });
          });
        }

        const xml = xmlBuffer.toString("utf-8");
        // Strip XML tags, decode common XML entities
        text = xml
          .replace(/<w:p[ >]/g, "\n<w:p>")
          .replace(/<[^>]+>/g, "")
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&quot;/g, '"')
          .replace(/&apos;/g, "'")
          .replace(/\n{3,}/g, "\n\n")
          .trim();
        break;
      }

      offset = idx + 4;
    }

    if (!text) {
      return "[DOCX text could not be extracted from this file.]";
    }

    return truncate(text);
  } catch (err) {
    throw new Error(`DOCX extraction failed: ${String(err)}`);
  }
}

function truncate(text: string): string {
  if (text.length <= MAX_CHARS) return text;
  return (
    text.slice(0, MAX_CHARS) +
    `\n\n[Document truncated at ${MAX_CHARS.toLocaleString()} characters. The full document is longer.]`
  );
}
