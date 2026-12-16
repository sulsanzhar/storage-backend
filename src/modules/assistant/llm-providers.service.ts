import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Env } from "../../config/env";
import type { MediaBuffer } from "../catalog/ports/integration.ports";
import { ListingAmenity } from "../listings/enums/listing-amenity.enum";
import { ListingType } from "../listings/enums/listing-type.enum";
import type {
  AssistantNoteCode,
  NormalizedAiItem,
  NormalizedAiResult,
} from "./dto/assistant-response.dto";

interface CompatibleProviderConfig {
  id: "groq" | "cerebras" | "mistral" | "openrouter";
  name: string;
  url: string;
  defaultModel: string;
  apiKeyEnv: "GROQ_API_KEY" | "CEREBRAS_API_KEY" | "MISTRAL_API_KEY" | "OPENROUTER_API_KEY";
  modelEnv: "GROQ_MODEL" | "CEREBRAS_MODEL" | "MISTRAL_MODEL" | "OPENROUTER_MODEL";
}

interface ProviderRunner {
  name: string;
  ask: (text: string) => Promise<{ ai: NormalizedAiResult; model: string }>;
}

export interface LlmAskOutcome {
  ai: NormalizedAiResult | null;
  model: string | null;
  errorCode: AssistantNoteCode | null;
}

const GEMINI_GENERATE_URL = "https://generativelanguage.googleapis.com/v1beta/models";

const COMPATIBLE_PROVIDERS: readonly CompatibleProviderConfig[] = [
  {
    id: "groq",
    name: "Groq",
    url: "https://api.groq.com/openai/v1/chat/completions",
    defaultModel: "openai/gpt-oss-120b",
    apiKeyEnv: "GROQ_API_KEY",
    modelEnv: "GROQ_MODEL",
  },
  {
    id: "cerebras",
    name: "Cerebras",
    url: "https://api.cerebras.ai/v1/chat/completions",
    defaultModel: "gpt-oss-120b",
    apiKeyEnv: "CEREBRAS_API_KEY",
    modelEnv: "CEREBRAS_MODEL",
  },
  {
    id: "mistral",
    name: "Mistral",
    url: "https://api.mistral.ai/v1/chat/completions",
    defaultModel: "ministral-14b-latest",
    apiKeyEnv: "MISTRAL_API_KEY",
    modelEnv: "MISTRAL_MODEL",
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    url: "https://openrouter.ai/api/v1/chat/completions",
    defaultModel: "openrouter/free",
    apiKeyEnv: "OPENROUTER_API_KEY",
    modelEnv: "OPENROUTER_MODEL",
  },
];

const RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "language",
    "items",
    "types",
    "max_price",
    "min_area",
    "amenities",
    "location",
    "radius_km",
    "summary",
    "tip",
    "has_explicit_size",
    "clarification_question",
  ],
  properties: {
    language: { type: "string", enum: ["ru", "kk", "en"] },
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "count", "volume_m3"],
        properties: {
          name: { type: "string" },
          count: { type: "integer" },
          volume_m3: { type: "number" },
        },
      },
    },
    types: {
      type: "array",
      items: {
        type: "string",
        enum: ["Гараж", "Бокс", "Кладовая", "Контейнер", "Комната", "Подвал"],
      },
    },
    max_price: { type: "number" },
    min_area: { type: "number" },
    amenities: {
      type: "array",
      items: { type: "string", enum: ["heat", "h24", "video", "lift", "security", "power"] },
    },
    location: { type: "string" },
    radius_km: { type: "number" },
    summary: { type: "string" },
    tip: { type: "string" },
    has_explicit_size: { type: "boolean" },
    clarification_question: { type: "string" },
  },
};

const SYSTEM_PROMPT = `Ты — ассистент сервиса аренды мест хранения в Алматы. Пользователь описывает, что хочет хранить и какие у него пожелания. Разбери запрос в JSON по схеме.

- language: язык запроса (ru — русский, kk — казахский, en — английский).
- items: каждая вещь отдельно; name — коротко, на языке запроса, с количеством («2 шкафа»); count — количество; volume_m3 — общий объём всех штук этой вещи с упаковкой (диван ≈ 2.5, шкаф ≈ 2.4, коробка ≈ 0.15, стиральная машина ≈ 0.6, велосипед ≈ 1.2, холодильник ≈ 1, кровать или матрас ≈ 2, комплект из 4 шин ≈ 0.5). Если вещей нет — пустой массив.
- types: только если пользователь сам назвал тип помещения (гараж, бокс, кладовая, контейнер, комната, подвал); иначе пустой массив.
- max_price: верхняя граница цены в тенге за месяц, если названа («до 30 тысяч» → 30000), иначе 0.
- min_area: площадь в м², только если пользователь назвал её сам, иначе 0.
- amenities: только явно упомянутые: heat — отопление; h24 — доступ 24/7; video — видеонаблюдение; lift — грузовой лифт; security — охрана; power — розетка.
- location: место в Алматы, рядом с которым искать, переписанное по-русски для геокодера. Если места нет или «рядом со мной» — пустая строка.
- radius_km: радиус в км, если назван, иначе 0.
- summary: одно-два предложения на языке запроса — что понял и что будем искать.
- tip: один практичный совет на языке запроса.
- has_explicit_size: true, если пользователь сам указал точные габариты/размеры вещей (например: 40x40x60 см, длина 2 м), объём в м³ или желаемую площадь помещения в м². Если названы только предметы без размеров/квадратуры — false.
- clarification_question: если items не пустой и has_explicit_size = false, напиши 1–2 коротких вежливых вопроса на языке запроса: попроси уточнить примерные размеры коробок/вещей (например, в см или м) или ориентировочную квадратуру (м²). Если has_explicit_size = true или items пустой — верни пустую строку "".`;

const VALID_LANGS = new Set(["ru", "kk", "en"]);
const VALID_AMENITIES = new Set<string>(Object.values(ListingAmenity));

const TYPE_MAP: Readonly<Record<string, ListingType>> = {
  гараж: ListingType.GARAGE,
  garage: ListingType.GARAGE,
  бокс: ListingType.BOX,
  box: ListingType.BOX,
  кладовая: ListingType.PANTRY,
  pantry: ListingType.PANTRY,
  контейнер: ListingType.CONTAINER,
  container: ListingType.CONTAINER,
  комната: ListingType.ROOM,
  room: ListingType.ROOM,
  подвал: ListingType.BASEMENT,
  basement: ListingType.BASEMENT,
};

function positiveNum(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function cleanStr(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function stripJsonFence(raw: string): string {
  return raw.replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
}

export function normalizeAiPayload(raw: unknown): NormalizedAiResult {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid AI JSON payload");
  }
  const obj = raw as Record<string, unknown>;

  const rawLang = cleanStr(obj.language);
  const language: "ru" | "kk" | "en" = VALID_LANGS.has(rawLang)
    ? (rawLang as "ru" | "kk" | "en")
    : "ru";

  const items: NormalizedAiItem[] = (Array.isArray(obj.items) ? obj.items : [])
    .map((entry) => {
      const item = entry as Record<string, unknown> | null;
      return {
        name: cleanStr(item?.name).slice(0, 80),
        count: Math.max(1, Math.round(positiveNum(item?.count)) || 1),
        volumeM3: Math.min(100, positiveNum(item?.volume_m3 ?? item?.volumeM3)),
      };
    })
    .filter((item) => item.name.length > 0 && item.volumeM3 > 0)
    .slice(0, 30);

  const types: ListingType[] = Array.from(
    new Set(
      (Array.isArray(obj.types) ? obj.types : [])
        .map((entry) => TYPE_MAP[cleanStr(entry).toLowerCase()])
        .filter((mapped): mapped is ListingType => mapped !== undefined),
    ),
  );

  const amenities: ListingAmenity[] = Array.from(
    new Set(
      (Array.isArray(obj.amenities) ? obj.amenities : [])
        .map((entry) => cleanStr(entry).toLowerCase())
        .filter((code): code is ListingAmenity => VALID_AMENITIES.has(code)),
    ),
  );

  return {
    language,
    items,
    types,
    maxPrice: positiveNum(obj.max_price ?? obj.maxPrice),
    minArea: Math.min(500, positiveNum(obj.min_area ?? obj.minArea)),
    amenities,
    location: cleanStr(obj.location).slice(0, 200),
    radiusKm: Math.min(50, positiveNum(obj.radius_km ?? obj.radiusKm)),
    summary: cleanStr(obj.summary).slice(0, 500),
    tip: cleanStr(obj.tip).slice(0, 300),
    hasExplicitSize: Boolean(obj.has_explicit_size ?? obj.hasExplicitSize),
    clarificationQuestion: cleanStr(obj.clarification_question ?? obj.clarificationQuestion).slice(
      0,
      400,
    ),
  };
}

@Injectable()
export class LlmProvidersService {
  private readonly hedgeMs: number;
  private readonly totalMs: number;

  constructor(private readonly config: ConfigService<Env, true>) {
    this.hedgeMs = 5000;
    this.totalMs = 25000;
  }

  async parseRequest(text: string): Promise<LlmAskOutcome> {
    const providers = this.buildProviders();
    if (providers.length === 0) {
      return { ai: null, model: null, errorCode: "AI_NO_PROVIDER" };
    }

    try {
      const winner = await this.askWithHedging(text, providers, this.hedgeMs, this.totalMs);
      return { ai: winner.ai, model: winner.model, errorCode: null };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const isTimeout = /timeout|aborted|deadline/i.test(message);
      return {
        ai: null,
        model: null,
        errorCode: isTimeout ? "AI_TIMEOUT" : "AI_UNAVAILABLE",
      };
    }
  }

  async analyzeItemPhotos(buffers: readonly MediaBuffer[]): Promise<NormalizedAiItem[] | null> {
    const apiKey = this.config.get("GEMINI_API_KEY", { infer: true });
    if (!apiKey || buffers.length === 0) {
      return null;
    }

    const model = this.config.get("GEMINI_MODEL", { infer: true }) ?? "gemini-2.5-flash-lite";
    const url = `${GEMINI_GENERATE_URL}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const parts: Array<Record<string, unknown>> = [
      {
        text: 'Identify storage items in these photos. Return JSON object: {"items": [{"name": "string", "count": 1, "volume_m3": 1.2}]}',
      },
      ...buffers.map((buf) => ({
        inline_data: {
          mime_type: buf.mimeType,
          data: buf.data.toString("base64"),
        },
      })),
    ];

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts }],
          generationConfig: { responseMimeType: "application/json" },
        }),
        signal: AbortSignal.timeout(12_000),
      });

      if (!res.ok) {
        return null;
      }

      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) {
        return null;
      }

      const parsed: unknown = JSON.parse(stripJsonFence(rawText));
      const normalized = normalizeAiPayload(parsed);
      return normalized.items;
    } catch {
      return null;
    }
  }

  private buildProviders(): ProviderRunner[] {
    const runners: ProviderRunner[] = [];

    const geminiKey = this.config.get("GEMINI_API_KEY", { infer: true });
    if (geminiKey) {
      const model = this.config.get("GEMINI_MODEL", { infer: true }) ?? "gemini-2.5-flash-lite";
      runners.push({
        name: "Gemini",
        ask: async (text) => ({
          ai: await this.askGemini(text, geminiKey, model),
          model,
        }),
      });
    }

    for (const provider of COMPATIBLE_PROVIDERS) {
      const apiKey = this.config.get(provider.apiKeyEnv, { infer: true });
      if (!apiKey) continue;
      const model = this.config.get(provider.modelEnv, { infer: true }) ?? provider.defaultModel;
      runners.push({
        name: provider.name,
        ask: async (text) => ({
          ai: await this.askCompatible(text, { url: provider.url, apiKey, model }),
          model,
        }),
      });
    }

    return runners;
  }

  private async askGemini(
    text: string,
    apiKey: string,
    model: string,
  ): Promise<NormalizedAiResult> {
    const url = `${GEMINI_GENERATE_URL}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: "user", parts: [{ text }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: RESPONSE_SCHEMA,
        },
      }),
      signal: AbortSignal.timeout(12_000),
    });

    if (!res.ok) {
      throw new Error(`Gemini HTTP ${res.status}`);
    }

    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const content = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!content) {
      throw new Error("Empty Gemini response");
    }

    return normalizeAiPayload(JSON.parse(stripJsonFence(content)));
  }

  private async askCompatible(
    text: string,
    options: { url: string; apiKey: string; model: string },
    strict = true,
  ): Promise<NormalizedAiResult> {
    const res = await fetch(options.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: options.model,
        messages: [
          {
            role: "system",
            content: `${SYSTEM_PROMPT}\n\nОтветь только JSON-объектом по схеме:\n${JSON.stringify(RESPONSE_SCHEMA)}`,
          },
          { role: "user", content: text },
        ],
        response_format: strict
          ? {
              type: "json_schema",
              json_schema: { name: "storage_request", strict: true, schema: RESPONSE_SCHEMA },
            }
          : { type: "json_object" },
      }),
      signal: AbortSignal.timeout(12_000),
    });

    const json = (await res.json().catch(() => ({}))) as {
      error?: { message?: string };
      message?: string;
      choices?: Array<{ message?: { content?: string } }>;
    };

    if (!res.ok) {
      const errMsg = json.error?.message ?? json.message ?? `HTTP ${res.status}`;
      if (strict && res.status === 400 && /schema|response_format|json/i.test(errMsg)) {
        return this.askCompatible(text, options, false);
      }
      throw new Error(errMsg);
    }

    const content = json.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error("Empty model response");
    }

    return normalizeAiPayload(JSON.parse(stripJsonFence(content)));
  }

  private askWithHedging(
    text: string,
    providers: readonly ProviderRunner[],
    hedgeMs: number,
    totalMs: number,
  ): Promise<{ ai: NormalizedAiResult; model: string }> {
    return new Promise((resolve, reject) => {
      const errors: string[] = [];
      let nextIdx = 0;
      let running = 0;
      let settled = false;
      let hedgeTimer: ReturnType<typeof setTimeout> | undefined;

      const finish = (cb: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(deadlineTimer);
        if (hedgeTimer) clearTimeout(hedgeTimer);
        cb();
      };

      const deadlineTimer = setTimeout(() => {
        finish(() => reject(new Error("AI deadline timeout")));
      }, totalMs);

      const launchNext = () => {
        if (settled || nextIdx >= providers.length) return;
        const provider = providers[nextIdx++]!;
        running += 1;

        if (nextIdx < providers.length) {
          hedgeTimer = setTimeout(launchNext, hedgeMs);
        }

        provider
          .ask(text)
          .then((result) => finish(() => resolve(result)))
          .catch((error: unknown) => {
            running -= 1;
            const msg = error instanceof Error ? error.message : String(error);
            errors.push(`${provider.name}: ${msg}`);
            if (settled) return;
            if (nextIdx < providers.length) {
              if (hedgeTimer) clearTimeout(hedgeTimer);
              launchNext();
            } else if (running === 0) {
              finish(() => reject(new Error(errors.join("; "))));
            }
          });
      };

      launchNext();
    });
  }
}
