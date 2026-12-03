
import multer from "multer";
import path from "node:path";
import { mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";

// Location where uploaded files will be stored
export const uploadDirectory = path.resolve(
  process.cwd(),
  "uploads"
);

// Create uploads folder if it does not exist
mkdirSync(uploadDirectory, { recursive: true });

// Configure file storage
const storage = multer.diskStorage({
  destination: (_req, _file, callback) => {
    callback(null, uploadDirectory);
  },

  filename: (_req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();

    const uniqueName = `${randomUUID()}${extension}`;

    callback(null, uniqueName);
  },
});

// Allowed image formats
const allowedMimeTypes = [
  "image/jpeg",
  "image/png",
  "image/webp",
];

// Configure Multer
export const upload = multer({
  storage,

  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 10,
  },

  fileFilter: (_req, file, callback) => {
    if (allowedMimeTypes.includes(file.mimetype)) {
      callback(null, true);
    } else {
      callback(
        new Error("Only JPEG, PNG and WebP images are allowed.")
      );
    }
  },
});
