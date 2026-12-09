import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Env } from "../../../config/env";
import { type AiRoom, DOORS, FLOORS, LIGHTS, WALLS } from "./room-builder";

/**
 * Room recognition from photos with Gemini (moved from the Vite dev plugin server/vision.js).
 * Never throws: returns `{ ai: null, aiError }` so the caller falls back to local analysis.
 */
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
const MODELS = ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-3.8-flash"];
export const MAX_VISION_IMAGES = 4;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "wall_material",
    "wall_color",
    "floor_material",
    "floor_color",
    "door",
    "shelves",
    "window",
    "light",
    "aspect",
    "ceiling_height_m",
    "objects",
    "summary",
  ],
  properties: {
    wall_material: { type: "string", enum: WALLS },
    wall_color: { type: "string", description: "HEX вида #a1b2c3 — основной цвет стен" },
    floor_material: { type: "string", enum: FLOORS },
    floor_color: { type: "string", description: "HEX вида #a1b2c3 — основной цвет пола" },
    door: { type: "string", enum: DOORS },
    shelves: { type: "boolean" },
    window: { type: "boolean" },
    light: { type: "string", enum: LIGHTS },
    aspect: {
      type: "number",
      description: "Отношение глубины к ширине помещения, например 2 для гаража 3×6",
    },
    ceiling_height_m: { type: "number" },
    objects: { type: "array", items: { type: "string" } },
    summary: { type: "string" },
  },
};

const num = (v: unknown, lo: number, hi: number) =>
  Number.isFinite(Number(v)) && Number(v) >= lo && Number(v) <= hi ? Number(v) : 0;

const prompt = (type: string, area: number, height: number) =>
  `Это фотографии помещения для хранения вещей (${type}${area ? `, ${area} м²` : ""}${height ? `, потолок ${height} м` : ""}), которое сдают в аренду.
Определи по фото, как выглядит помещение изнутри, чтобы построить его упрощённую 3D-модель:
- wall_material и wall_color — материал и основной цвет стен (HEX);
- floor_material и floor_color — материал и основной цвет пола (HEX);
- door — тип входа: roll-up (рольставня), swing-gate (распашные гаражные ворота), door (обычная дверь), container-doors (двери морского контейнера);
- shelves — есть ли стеллажи или полки; window — есть ли окно; light — тёплый или холодный свет;
- aspect — примерное отношение глубины к ширине (1–4); ceiling_height_m — высота потолка, если можно оценить, иначе 0;
- objects — до 6 заметных предметов или деталей на фото, по-русски, коротко;
- summary — одно предложение по-русски: что видно на фото.
Если на фото не помещение — всё равно заполни поля наиболее вероятными значениями и напиши об этом в summary.`;

function pick<T extends string>(v: unknown, list: readonly T[], def: T): T {
  return list.includes(v as T) ? (v as T) : def;
}
const hex = (v: unknown) =>
  typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim() : "";

export function normalizeAiRoom(ai: Record<string, unknown>): AiRoom {
  return {
    wall_material: pick(ai.wall_material, WALLS, "plaster"),
    wall_color: hex(ai.wall_color),
    floor_material: pick(ai.floor_material, FLOORS, "concrete"),
    floor_color: hex(ai.floor_color),
    door: pick(ai.door, DOORS, "door"),
    shelves: Boolean(ai.shelves),
    window: Boolean(ai.window),
    light: pick(ai.light, LIGHTS, "cold"),
    aspect: num(ai.aspect, 0.5, 6),
    ceiling_height_m: num(ai.ceiling_height_m, 1.6, 6),
    objects: (Array.isArray(ai.objects) ? ai.objects : [])
      .filter((o): o is string => typeof o === "string")
      .map((o) => o.slice(0, 60))
      .slice(0, 6),
    summary: typeof ai.summary === "string" ? ai.summary.slice(0, 300) : "",
  };
}

export interface VisionResult {
  ai: AiRoom | null;
  model?: string;
  aiError?: string;
}

class RetryableError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

@Injectable()
export class RoomVisionService {
  constructor(private readonly config: ConfigService<Env, true>) {}

  async analyze(params: {
    images: string[];
    type: string;
    area: number;
    height: number;
  }): Promise<VisionResult> {
    const apiKey = this.config.get("GEMINI_API_KEY", { infer: true });
    if (!apiKey) return { ai: null, aiError: "no_key" };
    const images = params.images
      .filter((s) => typeof s === "string" && s.length < 1.5e6)
      .slice(0, MAX_VISION_IMAGES);
    if (!images.length) return { ai: null, aiError: "no_images" };

    const preferred = this.config.get("GEMINI_MODEL", { infer: true });
    const models = [preferred, ...MODELS].filter(
      (m, i, a): m is string => Boolean(m) && a.indexOf(m) === i,
    );
    let last: Error | undefined;
    for (const model of models) {
      try {
        const ai = normalizeAiRoom(
          await this.ask(
            apiKey,
            model,
            images,
            prompt(params.type, num(params.area, 0.5, 1000), num(params.height, 1, 10)),
          ),
        );
        return { ai, model: `Gemini · ${model}` };
      } catch (error) {
        last = error as Error;
        const retryable =
          error instanceof RetryableError
            ? error.retryable
            : (error as Error).name === "TimeoutError";
        if (!retryable) break;
      }
    }
    return { ai: null, aiError: last?.message || "ИИ недоступен" };
  }

  private async ask(
    apiKey: string,
    model: string,
    images: string[],
    text: string,
  ): Promise<Record<string, unknown>> {
    const res = await fetch(GEMINI_URL, {
      method: "POST",
      headers: {
        "x-goog-api-key": apiKey,
        "Content-Type": "application/json",
        "Api-Revision": "2026-05-20",
      },
      body: JSON.stringify({
        model,
        input: [
          { type: "text", text },
          ...images.map((data) => ({ type: "image", data, mime_type: "image/jpeg" })),
        ],
        store: false,
        response_format: { type: "text", mime_type: "application/json", schema: SCHEMA },
      }),
      signal: AbortSignal.timeout(20000),
    });
    const json = (await res.json().catch(() => ({}))) as {
      error?: { message?: string };
      steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
    };
    if (!res.ok) {
      throw new RetryableError(
        json.error?.message || `Gemini ответил ${res.status}`,
        res.status === 429 || res.status >= 500 || res.status === 404,
      );
    }
    const out = (json.steps ?? [])
      .filter((s) => s.type === "model_output")
      .flatMap((s) => s.content ?? [])
      .find((c) => c.type === "text");
    if (!out?.text) throw new RetryableError("Пустой ответ модели", false);
    return JSON.parse(out.text) as Record<string, unknown>;
  }
}
