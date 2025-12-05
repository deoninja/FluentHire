import React, { useState, useRef, useEffect } from 'react';
import { Mic, Square, Play, RefreshCcw, Award, AlertCircle, Volume2, ArrowRight, Lightbulb } from 'lucide-react';
import { analyzePronunciation, generateShadowingContent, generateSpeech } from '../services/geminiService';
import { UserContext, PronunciationFeedback } from '../types';
import { AudioVisualizer } from './AudioVisualizer';
import { base64ToUint8Array, decodeAudioData } from '../utils/audioUtils';

interface PronunciationCoachProps {
  userContext: UserContext;
}

export const PronunciationCoach: React.FC<PronunciationCoachProps> = ({ userContext }) => {
  const [isRecording, setIsRecording] = useState(false);
  const [isPlayingReference, setIsPlayingReference] = useState(false);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isLoadingContent, setIsLoadingContent] = useState(false);
  const [feedback, setFeedback] = useState<PronunciationFeedback | null>(null);
  const [mediaRecorder, setMediaRecorder] = useState<MediaRecorder | null>(null);
  const [targetPhrase, setTargetPhrase] = useState<string>("");
  const [referenceAudioData, setReferenceAudioData] = useState<string | null>(null);
  
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const loadNewContent = async () => {
      setIsLoadingContent(true);
      setFeedback(null);
      setAudioUrl(null);
      setReferenceAudioData(null);
      setAnalyser(null);
      try {
          const phrase = await generateShadowingContent(userContext.targetJob);
          setTargetPhrase(phrase);
          // Pre-fetch TTS
          const audioBase64 = await generateSpeech(phrase);
          setReferenceAudioData(audioBase64);
      } catch (e) {
          console.error("Failed to load content", e);
      } finally {
          setIsLoadingContent(false);
      }
  };

  // Safe cleanup
  useEffect(() => {
      loadNewContent();
      return () => {
          if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
              audioContextRef.current.close().catch(e => console.debug("AudioContext cleanup", e));
          }
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userContext]);

  const playReference = async () => {
      if (!referenceAudioData) return;
      
      try {
          setIsPlayingReference(true);
          
          // Create a new context for playback to ensure fresh state
          const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
          
          // Create Analyser for the reference audio
          const ana = ctx.createAnalyser();
          ana.fftSize = 256;
          setAnalyser(ana);

          const buffer = await decodeAudioData(base64ToUint8Array(referenceAudioData), ctx, 24000); // 24k is default for Gemini TTS
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          
          // Connect Source -> Analyser -> Destination
          source.connect(ana);
          ana.connect(ctx.destination);
          
          source.onended = () => {
              setIsPlayingReference(false);
              setAnalyser(null); // Clear visualizer when done
              if(ctx.state !== 'closed') ctx.close().catch(() => {});
          };
          source.start();
      } catch (e) {
          console.error("Error playing reference", e);
          setIsPlayingReference(false);
          setAnalyser(null);
      }
  };

  const startRecording = async () => {
    try {
      setFeedback(null);
      setAudioUrl(null);
      chunksRef.current = [];
      
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      
      // Setup Visualizer
      if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
          audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
      }
      
      const ana = audioContextRef.current.createAnalyser();
      ana.fftSize = 256;
      const source = audioContextRef.current.createMediaStreamSource(stream);
      source.connect(ana);
      setAnalyser(ana);

      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      
      recorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        const url = URL.createObjectURL(blob);
        setAudioUrl(url);
        
        // Stop all tracks
        stream.getTracks().forEach(track => track.stop());
        
        handleAnalysis(blob);
      };

      recorder.start();
      setMediaRecorder(recorder);
      setIsRecording(true);

    } catch (err) {
      console.error("Error accessing mic", err);
    }
  };

  const stopRecording = () => {
    if (mediaRecorder && isRecording) {
      mediaRecorder.stop();
      setIsRecording(false);
      setAnalyser(null);
    }
  };

  const handleAnalysis = async (audioBlob: Blob) => {
    setIsAnalyzing(true);
    try {
      const reader = new FileReader();
      reader.readAsDataURL(audioBlob);
      reader.onloadend = async () => {
        const base64String = reader.result as string;
        const base64 = base64String.split(',')[1];
        
        const result = await analyzePronunciation(base64, audioBlob.type, userContext.targetJob, targetPhrase);
        setFeedback(result);
        setIsAnalyzing(false);
      };
    } catch (e) {
      console.error(e);
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto p-4 grid grid-cols-1 md:grid-cols-2 gap-6">
      <style>{`
        @keyframes correction-glow {
          0% { opacity: 0; transform: scale(0.98); background-color: #ffe4e6; border-color: #fecaca; }
          50% { opacity: 1; transform: scale(1.02); background-color: #fecaca; border-color: #fca5a5; box-shadow: 0 0 12px rgba(244, 63, 94, 0.25); }
          100% { opacity: 1; transform: scale(1); background-color: #fef2f2; border-color: #fee2e2; box-shadow: none; }
        }
        .correction-item {
          animation: correction-glow 0.8s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
          opacity: 0;
        }
      `}</style>
      
      {/* Practice Section */}
      <div className="bg-white rounded-2xl shadow-xl p-8 flex flex-col items-center justify-center border border-indigo-50 relative">
        <h2 className="text-xl font-bold text-slate-800 mb-6 flex items-center gap-2">
            Shadowing Practice
        </h2>
        
        {isLoadingContent ? (
            <div className="flex flex-col items-center justify-center h-40 w-full animate-pulse">
                <div className="h-4 bg-slate-200 rounded w-3/4 mb-2"></div>
                <div className="h-4 bg-slate-200 rounded w-1/2"></div>
            </div>
        ) : (
            <div className="w-full">
                <div className="bg-slate-50 p-6 rounded-xl border border-slate-200 mb-6 w-full text-center relative group">
                    <p className="text-lg text-slate-700 font-medium leading-relaxed">"{targetPhrase}"</p>
                    <button 
                        onClick={playReference}
                        disabled={isPlayingReference || !referenceAudioData}
                        className={`absolute -top-3 -right-3 bg-indigo-600 text-white p-2 rounded-full shadow-lg hover:bg-indigo-700 disabled:opacity-50 transition-all ${!isPlayingReference && referenceAudioData ? 'ring-4 ring-indigo-100 animate-pulse' : ''}`}
                        title="Listen to native pronunciation"
                    >
                        <Volume2 size={20} className={isPlayingReference ? 'animate-bounce' : ''} />
                    </button>
                </div>

                <div className="h-24 w-full mb-6">
                    {(isRecording || isPlayingReference) ? (
                        <AudioVisualizer 
                            analyser={analyser} 
                            isActive={true} 
                            barColor={isPlayingReference ? '#6366f1' : '#f43f5e'} // Indigo for AI, Red for User
                        />
                    ) : (
                        <div className="h-full flex items-center justify-center text-slate-300 bg-slate-50 rounded-lg text-sm border-2 border-dashed border-slate-200">
                           {isAnalyzing ? "Analyzing..." : "Voice Visualizer"}
                        </div>
                    )}
                </div>

                <div className="flex justify-center gap-4">
                    {!isRecording ? (
                        <button 
                            onClick={startRecording}
                            disabled={isAnalyzing || isPlayingReference}
                            className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-8 py-4 rounded-full font-semibold transition-all shadow-lg hover:shadow-indigo-200 disabled:opacity-50"
                        >
                            <Mic size={20} />
                            {feedback ? "Try Again" : "Record"}
                        </button>
                    ) : (
                        <button 
                            onClick={stopRecording}
                            className="flex items-center gap-2 bg-red-500 hover:bg-red-600 text-white px-8 py-4 rounded-full font-semibold transition-all animate-pulse"
                        >
                            <Square size={20} />
                            Stop
                        </button>
                    )}
                </div>
            </div>
        )}
      </div>

      {/* Analysis Section */}
      <div className="bg-white rounded-2xl shadow-xl p-8 border border-indigo-50 min-h-[400px] flex flex-col">
        <h2 className="text-xl font-bold text-slate-800 mb-6 flex items-center gap-2">
            <Award className="text-amber-500" />
            AI Feedback
        </h2>

        {isAnalyzing && (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-500">
                <RefreshCcw className="w-8 h-8 animate-spin mb-2 text-indigo-500" />
                <p>Analyzing intonation and accuracy...</p>
            </div>
        )}

        {!isAnalyzing && !feedback && (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-400 text-center space-y-4">
                <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center">
                    <Mic size={32} className="text-slate-300" />
                </div>
                <p>1. Listen to the phrase.<br/>2. Record yourself shadowing it.<br/>3. Get instant corrections.</p>
            </div>
        )}

        {!isAnalyzing && feedback && (
            <div className="space-y-6 animate-fade-in flex-1">
                {/* Score */}
                <div className="flex items-center justify-between bg-slate-50 p-4 rounded-xl">
                    <span className="font-semibold text-slate-600">Accuracy Score</span>
                    <span className={`text-2xl font-bold ${feedback.score > 80 ? 'text-green-500' : feedback.score > 60 ? 'text-amber-500' : 'text-red-500'}`}>
                        {feedback.score}/100
                    </span>
                </div>

                {/* What AI Heard */}
                <div>
                    <h3 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-2">You said:</h3>
                    <p className="text-slate-700 italic border-l-4 border-indigo-300 pl-4 py-1">"{feedback.transcription}"</p>
                </div>

                {/* Corrections */}
                <div>
                    <h3 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-2 flex items-center gap-2">
                        <AlertCircle size={14} /> Improvements
                    </h3>
                    <ul className="space-y-2">
                        {feedback.corrections.length > 0 ? feedback.corrections.map((c, i) => (
                            <li 
                                key={i} 
                                className="bg-red-50 text-red-800 p-3 rounded-lg text-sm border border-red-100 correction-item"
                                style={{ animationDelay: `${i * 150}ms` }}
                            >
                                {c}
                            </li>
                        )) : (
                            <li className="text-green-600 text-sm bg-green-50 p-3 rounded-lg border border-green-100">Excellent! You matched the target sentence perfectly.</li>
                        )}
                    </ul>
                </div>

                {/* Tips */}
                <div className="bg-indigo-50 p-4 rounded-xl">
                    <h3 className="font-semibold text-indigo-900 mb-1">Coach's Tip</h3>
                    <p className="text-sm text-indigo-800">{feedback.tips}</p>
                </div>

                 {/* General Tips Section */}
                <div className="mt-6 pt-5 border-t border-slate-100">
                    <h3 className="text-sm font-bold text-slate-700 uppercase tracking-wider mb-3 flex items-center gap-2">
                        <Lightbulb size={16} className="text-amber-500" /> 
                        Quick Pronunciation Tips
                    </h3>
                    <div className="grid grid-cols-1 gap-3">
                         <div className="bg-amber-50 p-3 rounded-lg border border-amber-100">
                            <span className="block text-xs font-bold text-amber-800 uppercase mb-1">Sentence Stress</span>
                            <p className="text-xs text-slate-600">English is stress-timed. Emphasize nouns & verbs clearly, but glide quickly over function words like "to", "the", and "a".</p>
                         </div>
                         <div className="bg-amber-50 p-3 rounded-lg border border-amber-100">
                            <span className="block text-xs font-bold text-amber-800 uppercase mb-1">Smooth Linking</span>
                            <p className="text-xs text-slate-600">Don't stop between words. Connect ending consonants to beginning vowels (e.g., say "an_apple" not "an apple").</p>
                         </div>
                         <div className="bg-amber-50 p-3 rounded-lg border border-amber-100">
                            <span className="block text-xs font-bold text-amber-800 uppercase mb-1">Confident Intonation</span>
                            <p className="text-xs text-slate-600">For statements, lower your pitch slightly at the end. Raising pitch can make you sound unsure or like you're asking a question.</p>
                         </div>
                    </div>
                </div>
            </div>
        )}

        {/* Next Button */}
        {!isAnalyzing && feedback && (
             <button 
                onClick={loadNewContent}
                className="mt-6 w-full flex items-center justify-center gap-2 text-indigo-600 font-semibold hover:bg-indigo-50 py-3 rounded-xl transition-colors"
            >
                Next Phrase <ArrowRight size={18} />
            </button>
        )}
      </div>
    </div>
  );
};
