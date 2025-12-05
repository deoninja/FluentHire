export enum AppMode {
  ONBOARDING = 'ONBOARDING',
  LIVE_INTERVIEW = 'LIVE_INTERVIEW',
  GRAMMAR_DRILL = 'GRAMMAR_DRILL',
  PRONUNCIATION = 'PRONUNCIATION',
  HISTORY = 'HISTORY'
}

export interface UserContext {
  targetJob: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model' | 'system';
  text: string;
  timestamp: Date;
}

export interface QuizQuestion {
  id: number;
  question: string;
  options: string[];
  correctAnswer: number; // Index
  explanation: string;
}

export interface PronunciationFeedback {
  score: number; // 0-100
  transcription: string;
  corrections: string[];
  tips: string;
}

export interface InterviewSummary {
  score: number;
  feedback: string;
  areasForImprovement: string[];
  date: string;
  jobRole: string;
}