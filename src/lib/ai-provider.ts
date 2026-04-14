import type { Env, ExamContext, ExtractedAnswers } from '../types';

export interface AIProvider {
  extractAnswersFromScan(imageBase64: string, examContext: ExamContext): Promise<ExtractedAnswers>;
  gradeOpenEndedAnswer(studentAnswer: string, modelAnswer: string, questionText: string): Promise<{ score: number; feedback: string }>;
}

function buildExtractionPrompt(examContext: ExamContext): string {
  const mcList = examContext.mc_questions
    .map((q) => `  Q${q.question_number}: ${q.question_text}`)
    .join('\n');
  const openList = examContext.open_questions
    .map((q) => `  Q${q.question_number}: ${q.question_text}`)
    .join('\n');

  return `You are looking at a scanned exam answer sheet. Extract all student answers from this image.

This exam has ${examContext.mc_question_count} multiple-choice questions and ${examContext.open_question_count} open-ended questions.

Multiple-choice questions:
${mcList || '  (none)'}

Open-ended questions:
${openList || '  (none)'}

For multiple-choice questions, extract the selected answer as A, B, C, or D.
For open-ended questions, extract the student's written response text as accurately as possible.

Respond with ONLY a JSON object (no markdown, no backticks, no explanation) in this exact format:
{"mc_answers":[{"question_number":1,"answer":"B"}],"open_answers":[{"question_number":1,"answer":"extracted text here"}]}

If you cannot read an answer, use null for the answer value. Return empty arrays if there are no questions of that type.`;
}

function buildGradingPrompt(studentAnswer: string, modelAnswer: string, questionText: string): string {
  return `Grade this student's answer to an exam question.

Question: ${questionText}

Model answer: ${modelAnswer}

Student's answer: ${studentAnswer}

Score the answer from 0 to 10 based on accuracy and completeness compared to the model answer.
Provide brief feedback explaining the score.

Respond with ONLY a JSON object (no markdown, no backticks, no explanation):
{"score":7,"feedback":"Good answer but missing key point about..."}`;
}

function parseJSON<T>(text: string): T {
  // Strip markdown code fences if present
  let cleaned = text.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '');
  }
  return JSON.parse(cleaned);
}

// --- Gemini Provider ---
export class GeminiProvider implements AIProvider {
  private apiKey: string;
  private model = 'gemini-2.5-flash-preview-04-17';

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async extractAnswersFromScan(imageBase64: string, examContext: ExamContext): Promise<ExtractedAnswers> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${this.apiKey}`;

    const mimeType = this.detectMimeType(imageBase64);

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: buildExtractionPrompt(examContext) },
            { inline_data: { mime_type: mimeType, data: imageBase64 } },
          ],
        }],
        generationConfig: { temperature: 0.1 },
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Gemini API error (${response.status}): ${err}`);
    }

    const data = await response.json() as any;
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Gemini returned no text content');

    return parseJSON<ExtractedAnswers>(text);
  }

  async gradeOpenEndedAnswer(studentAnswer: string, modelAnswer: string, questionText: string): Promise<{ score: number; feedback: string }> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${this.apiKey}`;

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [{ text: buildGradingPrompt(studentAnswer, modelAnswer, questionText) }],
        }],
        generationConfig: { temperature: 0.1 },
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Gemini API error (${response.status}): ${err}`);
    }

    const data = await response.json() as any;
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Gemini returned no text content');

    return parseJSON<{ score: number; feedback: string }>(text);
  }

  private detectMimeType(base64: string): string {
    if (base64.startsWith('/9j/')) return 'image/jpeg';
    if (base64.startsWith('iVBOR')) return 'image/png';
    if (base64.startsWith('JVBER')) return 'application/pdf';
    return 'image/jpeg';
  }
}

// --- Anthropic Provider ---
export class AnthropicProvider implements AIProvider {
  private apiKey: string;
  private model = 'claude-sonnet-4-20250514';

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async extractAnswersFromScan(imageBase64: string, examContext: ExamContext): Promise<ExtractedAnswers> {
    const mediaType = this.detectMediaType(imageBase64);

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 4096,
        messages: [{
          role: 'user',
          content: [
            {
              type: 'image',
              source: { type: 'base64', media_type: mediaType, data: imageBase64 },
            },
            { type: 'text', text: buildExtractionPrompt(examContext) },
          ],
        }],
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Anthropic API error (${response.status}): ${err}`);
    }

    const data = await response.json() as any;
    const text = data.content?.[0]?.text;
    if (!text) throw new Error('Anthropic returned no text content');

    return parseJSON<ExtractedAnswers>(text);
  }

  async gradeOpenEndedAnswer(studentAnswer: string, modelAnswer: string, questionText: string): Promise<{ score: number; feedback: string }> {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 1024,
        messages: [{
          role: 'user',
          content: buildGradingPrompt(studentAnswer, modelAnswer, questionText),
        }],
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Anthropic API error (${response.status}): ${err}`);
    }

    const data = await response.json() as any;
    const text = data.content?.[0]?.text;
    if (!text) throw new Error('Anthropic returned no text content');

    return parseJSON<{ score: number; feedback: string }>(text);
  }

  private detectMediaType(base64: string): string {
    if (base64.startsWith('/9j/')) return 'image/jpeg';
    if (base64.startsWith('iVBOR')) return 'image/png';
    if (base64.startsWith('JVBER')) return 'application/pdf';
    return 'image/jpeg';
  }
}

// --- OpenAI Provider ---
export class OpenAIProvider implements AIProvider {
  private apiKey: string;
  private model = 'gpt-4o-mini';

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async extractAnswersFromScan(imageBase64: string, examContext: ExamContext): Promise<ExtractedAnswers> {
    const mimeType = this.detectMimeType(imageBase64);
    const dataUrl = `data:${mimeType};base64,${imageBase64}`;

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: buildExtractionPrompt(examContext) },
            { type: 'image_url', image_url: { url: dataUrl } },
          ],
        }],
        temperature: 0.1,
        max_tokens: 4096,
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`OpenAI API error (${response.status}): ${err}`);
    }

    const data = await response.json() as any;
    const text = data.choices?.[0]?.message?.content;
    if (!text) throw new Error('OpenAI returned no text content');

    return parseJSON<ExtractedAnswers>(text);
  }

  async gradeOpenEndedAnswer(studentAnswer: string, modelAnswer: string, questionText: string): Promise<{ score: number; feedback: string }> {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages: [{
          role: 'user',
          content: buildGradingPrompt(studentAnswer, modelAnswer, questionText),
        }],
        temperature: 0.1,
        max_tokens: 1024,
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`OpenAI API error (${response.status}): ${err}`);
    }

    const data = await response.json() as any;
    const text = data.choices?.[0]?.message?.content;
    if (!text) throw new Error('OpenAI returned no text content');

    return parseJSON<{ score: number; feedback: string }>(text);
  }

  private detectMimeType(base64: string): string {
    if (base64.startsWith('/9j/')) return 'image/jpeg';
    if (base64.startsWith('iVBOR')) return 'image/png';
    if (base64.startsWith('JVBER')) return 'application/pdf';
    return 'image/jpeg';
  }
}

// --- Provider Selection ---
export function getAIProvider(env: Env): AIProvider | null {
  const provider = env.AI_PROVIDER || 'gemini';

  switch (provider) {
    case 'gemini':
      if (!env.GEMINI_API_KEY) return null;
      return new GeminiProvider(env.GEMINI_API_KEY);
    case 'anthropic':
      if (!env.ANTHROPIC_API_KEY) return null;
      return new AnthropicProvider(env.ANTHROPIC_API_KEY);
    case 'openai':
      if (!env.OPENAI_API_KEY) return null;
      return new OpenAIProvider(env.OPENAI_API_KEY);
    default:
      return null;
  }
}
