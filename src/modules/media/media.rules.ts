import { MediaPurpose } from "./entities/media.entity";

const MB = 1024 * 1024;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export interface MediaRule {
  maxBytes: number;
  /** Allowed MIME types (checked by magic bytes when `sniff`); `null` = any type. */
  types: readonly string[] | null;
  sniff: boolean;
  /** Public files are served without a signature. Listing photos become public once published. */
  isPublic: boolean;
  label: string;
}

/**
 * Limits and access per purpose.
 * HEIC is converted to JPEG in the browser (existing heic-to step) before upload.
 */
export const MEDIA_RULES: Record<MediaPurpose, MediaRule> = {
  [MediaPurpose.LISTING]: {
    maxBytes: 10 * MB,
    types: IMAGE_TYPES,
    sniff: true,
    isPublic: false,
    label: "фото",
  },
  [MediaPurpose.REVIEW]: {
    maxBytes: 10 * MB,
    types: IMAGE_TYPES,
    sniff: true,
    isPublic: true,
    label: "фото к отзыву",
  },
  [MediaPurpose.ASSISTANT]: {
    maxBytes: 10 * MB,
    types: IMAGE_TYPES,
    sniff: true,
    isPublic: false,
    label: "фото для ассистента",
  },
  [MediaPurpose.AVATAR]: {
    maxBytes: 5 * MB,
    types: ["image/jpeg", "image/png"],
    sniff: true,
    isPublic: true,
    label: "аватар",
  },
  [MediaPurpose.CHAT]: {
    maxBytes: 20 * MB,
    types: null,
    sniff: false,
    isPublic: false,
    label: "вложение",
  },
};

export const LISTING_MIN_PHOTOS = 3;
export const LISTING_MAX_PHOTOS = 15;
/** Multer hard cap (largest per-purpose limit); per-purpose limits are enforced in MediaService. */
export const UPLOAD_HARD_LIMIT = 20 * MB;

/** Detects the real image type from magic bytes so a renamed file cannot pass as an image. */
export function sniffImageType(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return "image/png";
  }
  if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") {
    return "image/webp";
  }
  if (
    buffer.toString("ascii", 4, 8) === "ftyp" &&
    /^(heic|heix|hevc|hevx|mif1|msf1)$/.test(buffer.toString("ascii", 8, 12))
  ) {
    return "image/heic";
  }
  return null;
}

export function isMediaPurpose(value: unknown): value is MediaPurpose {
  return typeof value === "string" && (Object.values(MediaPurpose) as string[]).includes(value);
}
