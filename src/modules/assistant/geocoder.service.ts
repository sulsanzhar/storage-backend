import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Env } from "../../config/env";
import { inAlmaty } from "../catalog/geo/districts";

export interface GeocodedPlace {
  lat: number;
  lng: number;
  label: string;
}

interface CacheEntry {
  expiresAt: number;
  value: GeocodedPlace | null;
}

const NOMINATIM_URL = "https://nominatim.openstreetmap.org/search";
const ALMATY_VIEWBOX = "76.70,43.42,77.15,43.10";
const CACHE_TTL_MS = 15 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 5000;

@Injectable()
export class GeocoderService {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly userAgent: string;

  constructor(config: ConfigService<Env, true>) {
    this.userAgent =
      config.get("NOMINATIM_USER_AGENT", { infer: true }) ?? "storage-spaces-api/1.0";
  }

  async geocodeInAlmaty(rawQuery: string): Promise<GeocodedPlace | null> {
    const query = rawQuery.trim();
    if (!query) {
      return null;
    }

    const cacheKey = query.toLowerCase();
    const now = Date.now();
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }

    const params = new URLSearchParams({
      q: /алмат|almaty/i.test(query) ? query : `${query}, Алматы`,
      format: "json",
      limit: "1",
      viewbox: ALMATY_VIEWBOX,
      bounded: "1",
    });

    try {
      const response = await fetch(`${NOMINATIM_URL}?${params.toString()}`, {
        headers: {
          "User-Agent": this.userAgent,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!response.ok) {
        this.putCache(cacheKey, null, now);
        return null;
      }

      const data = (await response.json()) as Array<{
        lat?: string;
        lon?: string;
        display_name?: string;
      }>;
      const first = data[0];
      if (!first) {
        this.putCache(cacheKey, null, now);
        return null;
      }

      const lat = Number(first.lat);
      const lng = Number(first.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || !inAlmaty({ lat, lng })) {
        this.putCache(cacheKey, null, now);
        return null;
      }

      const result: GeocodedPlace = {
        lat,
        lng,
        label:
          first.display_name
            ?.split(",")
            .map((part) => part.trim())
            .filter(Boolean)
            .slice(0, 2)
            .join(", ") || query,
      };
      this.putCache(cacheKey, result, now);
      return result;
    } catch {
      this.putCache(cacheKey, null, now);
      return null;
    }
  }

  private putCache(key: string, value: GeocodedPlace | null, now: number): void {
    if (this.cache.size > 1000) {
      for (const [k, entry] of this.cache.entries()) {
        if (entry.expiresAt <= now) {
          this.cache.delete(k);
        }
      }
    }
    this.cache.set(key, { value, expiresAt: now + CACHE_TTL_MS });
    while (this.cache.size > 1000) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) break;
      this.cache.delete(oldest);
    }
  }
}
