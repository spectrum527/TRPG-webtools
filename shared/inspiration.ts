import { z } from 'zod';

export const HYDROGEN_MODEL = 'gemini-4-hydrogen';
export const ThinkingLevelSchema = z.enum(['low', 'medium', 'high', 'xhigh']);
export type ThinkingLevel = z.infer<typeof ThinkingLevelSchema>;
export const DEFAULT_THINKING_LEVEL: ThinkingLevel = 'high';
export const INSPIRATION_TIMEOUT_MS = 120_000;

export interface InspirationStatus {
  aiConfigured: boolean;
  aiModel: string;
}
