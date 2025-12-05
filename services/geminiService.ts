import { GoogleGenAI, Type, Modality } from "@google/genai";
import { QuizQuestion, PronunciationFeedback } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export const generateGrammarQuiz = async (jobRole: string, difficulty: string): Promise<QuizQuestion[]> => {
  const prompt = `Create a grammar and vocabulary quiz specifically for a "${jobRole}" job interview at a "${difficulty}" English level.
  Focus on professional communication, tense consistency, and polite phrasing.
  Generate 3 multiple-choice questions.`;

  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.INTEGER },
            question: { type: Type.STRING },
            options: { 
              type: Type.ARRAY, 
              items: { type: Type.STRING } 
            },
            correctAnswer: { type: Type.INTEGER, description: "Index of the correct option (0-3)" },
            explanation: { type: Type.STRING, description: "Why this answer is correct and others are wrong." }
          },
          required: ["id", "question", "options", "correctAnswer", "explanation"]
        }
      }
    }
  });

  if (response.text) {
    return JSON.parse(response.text) as QuizQuestion[];
  }
  throw new Error("Failed to generate quiz");
};

export const generateShadowingContent = async (jobRole: string): Promise<string> => {
    const prompt = `Generate a single, professional interview response sentence for a ${jobRole} role. 
    It should be approximately 10-15 words long, using strong action verbs and professional vocabulary suitable for shadowing practice.
    Output ONLY the sentence.`;

    const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: prompt
    });

    return response.text?.trim() || "I am confident that my skills align perfectly with the requirements of this position.";
};

export const generateSpeech = async (text: string): Promise<string> => {
    const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text }] }],
        config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
                voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: 'Kore' },
                },
            },
        },
    });

    const audioData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (audioData) {
        return audioData;
    }
    throw new Error("Failed to generate speech");
};

export const analyzePronunciation = async (audioBase64: string, mimeType: string, jobRole: string, targetText: string): Promise<PronunciationFeedback> => {
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: {
      parts: [
        {
          inlineData: {
            data: audioBase64,
            mimeType: mimeType
          }
        },
        {
          text: `The user is practicing shadowing for a ${jobRole} interview. 
          Target Sentence: "${targetText}"
          
          1. Transcribe the user's speech.
          2. Compare it with the Target Sentence.
          3. Analyze pronunciation, intonation, and missing words.
          4. Return the result in JSON.`
        }
      ]
    },
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          score: { type: Type.INTEGER, description: "Overall accuracy score 0-100" },
          transcription: { type: Type.STRING, description: "What the AI heard" },
          corrections: { 
            type: Type.ARRAY, 
            items: { type: Type.STRING },
            description: "List of specific words pronounced incorrectly or missed."
          },
          tips: { type: Type.STRING, description: "Advice on intonation or stress to match the target." }
        }
      }
    }
  });

  if (response.text) {
    return JSON.parse(response.text) as PronunciationFeedback;
  }
  throw new Error("Failed to analyze audio");
};