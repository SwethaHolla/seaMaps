import { GoogleGenAI } from '@google/genai';
import { config } from '../config';

export interface GeminiTurn {
  role: 'user' | 'model';
  text: string;
}

let client: GoogleGenAI | null = null;

function getClient(): GoogleGenAI {
  if (!client) {
    client = new GoogleGenAI({ apiKey: config.GEMINI_API_KEY });
  }
  return client;
}

export async function generateReply(
  systemInstruction: string,
  history: GeminiTurn[],
  message: string,
): Promise<string> {
  const response = await getClient().models.generateContent({
    model: config.GEMINI_MODEL,
    contents: [
      ...history.map((turn) => ({ role: turn.role, parts: [{ text: turn.text }] })),
      { role: 'user', parts: [{ text: message }] },
    ],
    config: {
      systemInstruction,
      temperature: 0.7,
      maxOutputTokens: 400,
    },
  });

  return response.text ?? '';
}
