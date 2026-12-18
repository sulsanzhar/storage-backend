import { z } from "zod";

const optionalEnvString = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().min(1).optional(),
);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGINS: z
    .string()
    .default("http://localhost:3000,http://localhost:5173")
    .transform((value) =>
      value
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  DEMO_PAYMENTS_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  TEST_PROVIDERS_MODE: z.enum(["sandbox", "production"]).default("sandbox"),
  UPLOAD_DIR: z.string().min(1).default("./uploads"),

  // Optional AI assistant providers and geocoder config
  GEMINI_API_KEY: optionalEnvString,
  GEMINI_MODEL: optionalEnvString,
  GROQ_API_KEY: optionalEnvString,
  GROQ_MODEL: optionalEnvString,
  CEREBRAS_API_KEY: optionalEnvString,
  CEREBRAS_MODEL: optionalEnvString,
  MISTRAL_API_KEY: optionalEnvString,
  MISTRAL_MODEL: optionalEnvString,
  OPENROUTER_API_KEY: optionalEnvString,
  OPENROUTER_MODEL: optionalEnvString,
  NOMINATIM_USER_AGENT: optionalEnvString,
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    throw new Error(`Invalid environment variables:\n${z.prettifyError(result.error)}`);
  }
  if (
    result.data.DEMO_PAYMENTS_ENABLED &&
    (result.data.NODE_ENV === "production" || result.data.TEST_PROVIDERS_MODE === "production")
  ) {
    throw new Error("Demo payments must be disabled in production");
  }
  return result.data;
}
