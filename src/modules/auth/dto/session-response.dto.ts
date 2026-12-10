import type { RefreshToken } from "../entities/refresh-token.entity";

function parseUserAgent(ua: string | null): {
  deviceName: string;
  deviceType: "desktop" | "mobile";
  browser: string;
} {
  const raw = ua ?? "";
  const isMobile = /iPhone|Android|Mobile|iPad/i.test(raw);
  let deviceName = "Computer";
  if (/Macintosh|Mac OS/i.test(raw)) deviceName = "MacBook / macOS";
  else if (/iPhone/i.test(raw)) deviceName = "iPhone";
  else if (/iPad/i.test(raw)) deviceName = "iPad";
  else if (/Android/i.test(raw)) deviceName = "Android";
  else if (/Windows/i.test(raw)) deviceName = "Windows PC";
  else if (/Linux/i.test(raw)) deviceName = "Linux PC";

  let browser = "Browser";
  if (/Edg\//i.test(raw)) browser = "Edge";
  else if (/Chrome\//i.test(raw)) browser = "Chrome";
  else if (/Safari\//i.test(raw) && !/Chrome\//i.test(raw)) browser = "Safari";
  else if (/Firefox\//i.test(raw)) browser = "Firefox";

  return { deviceName, deviceType: isMobile ? "mobile" : "desktop", browser };
}

export class SessionResponseDto {
  id!: string;
  deviceName!: string;
  deviceType!: "desktop" | "mobile";
  browser!: string;
  ipAddress!: string | null;
  createdAt!: Date;
  lastActiveAt!: Date;
  current!: boolean;

  static fromEntity(token: RefreshToken, current: boolean): SessionResponseDto {
    const parsed = parseUserAgent(token.userAgent);
    return {
      id: token.id,
      deviceName: parsed.deviceName,
      deviceType: parsed.deviceType,
      browser: parsed.browser,
      ipAddress: token.ipAddress,
      createdAt: token.createdAt,
      lastActiveAt: token.updatedAt,
      current,
    };
  }
}
