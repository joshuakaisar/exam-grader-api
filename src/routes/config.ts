import { Hono } from 'hono';
import type { Env, ApiConfig } from '../types';

const config = new Hono<{ Bindings: Env }>();

config.get('/', (c) => {
  const provider = c.env.AI_PROVIDER || 'gemini';
  const hasKey =
    !!c.env.GEMINI_API_KEY ||
    !!c.env.ANTHROPIC_API_KEY ||
    !!c.env.OPENAI_API_KEY;

  const aiEnabled = hasKey;

  const result: ApiConfig = {
    ai_enabled: aiEnabled,
    ai_provider: aiEnabled ? provider : null,
    ocr_enabled: aiEnabled,
    ai_grading_enabled: aiEnabled,
  };

  return c.json(result);
});

export default config;
