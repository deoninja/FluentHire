import React, { useEffect, useRef, useState, useCallback } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality, Type, Tool } from '@google/genai';
import { UserContext, InterviewSummary } from '../types';
import { Mic, MicOff, PhoneOff, Bot, Loader2, Play, Save, Star, TrendingUp, AlertCircle } from 'lucide-react';
import { createPcmBlob, decodeAudioData, base64ToUint8Array, downsampleTo16k } from '../utils/audioUtils';
import { AudioVisualizer } from './AudioVisualizer';

interface LiveConversationProps {
  userContext: UserContext;
  onEndSession: () => void;
}

// Gemini Live API prefers 16kHz for input
const INPUT_TARGET_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;

const summaryTool: Tool = {
  functionDeclarations: [{
    name: "saveInterviewSummary",
    description: "Call this function when the interview ends to save the candidate's evaluation scores.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        score: { type: Type.NUMBER, description: "Performance score from 0-100 based on grammar, pronunciation, and answer quality." },
        feedback: { type: Type.STRING, description: "A concise summary of the candidate's performance." },
        areasForImprovement: { 
          type: Type.ARRAY, 
          items: { type: Type.STRING },
          description: "List of 3 specific skills or areas the candidate needs to practice." 
        }
      },
      required: ["score", "feedback", "areasForImprovement"]
    }
  }]
};

export const LiveConversation: React.FC<LiveConversationProps> = ({ userContext, onEndSession }) => {
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isEnding, setIsEnding] = useState(false);
  const [isMicOn, setIsMicOn] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  // Summary State
  const [summary, setSummary] = useState<InterviewSummary | null>(null);
  const [showSummaryModal, setShowSummaryModal] = useState(false);

  // Refs for Audio Contexts and Processing
  const inputAudioContextRef = useRef<AudioContext | null>(null);
  const outputAudioContextRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const sessionRef = useRef<any>(null); 
  const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const isConnectedRef = useRef<boolean>(false);
  
  // Analysers for Visualizer
  const [inputAnalyser, setInputAnalyser] = useState<AnalyserNode | null>(null);
  const [outputAnalyser, setOutputAnalyser] = useState<AnalyserNode | null>(null);

  // Sync ref with state
  useEffect(() => {
    isConnectedRef.current = isConnected;
  }, [isConnected]);

  const disconnect = useCallback(() => {
    // 1. Stop Microphone Stream
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => track.stop());
      mediaStreamRef.current = null;
    }

    // 2. Disconnect ScriptProcessor
    if (scriptProcessorRef.current) {
      scriptProcessorRef.current.disconnect();
      scriptProcessorRef.current = null;
    }

    // 3. Close Audio Contexts safely
    const safeClose = async (ctx: AudioContext | null) => {
      if (ctx && ctx.state !== 'closed') {
        try {
          await ctx.close();
        } catch (e) {
          // Ignore errors during close
        }
      }
    };

    safeClose(inputAudioContextRef.current);
    inputAudioContextRef.current = null;

    safeClose(outputAudioContextRef.current);
    outputAudioContextRef.current = null;
    
    // 4. Close Session
    if (sessionRef.current) {
      try {
          if (typeof sessionRef.current.close === 'function') {
            sessionRef.current.close(); 
          }
      } catch (e) {
          console.warn("Error closing session", e);
      }
      sessionRef.current = null;
    }

    setIsConnected(false);
    setIsConnecting(false);
    setIsEnding(false);
  }, []);

  const connectToGemini = async () => {
    if (isConnected || isConnecting) return;

    try {
      setError(null);
      setIsConnecting(true);

      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      
      // Initialize Audio Contexts
      // We attempt to ask for 16kHz, but the browser may ignore this and use the hardware rate (e.g. 48kHz).
      // We will handle downsampling manually in the process loop.
      inputAudioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: INPUT_TARGET_SAMPLE_RATE });
      outputAudioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: OUTPUT_SAMPLE_RATE });
      
      // Explicitly resume contexts to bypass autoplay policies
      if (inputAudioContextRef.current.state === 'suspended') await inputAudioContextRef.current.resume();
      if (outputAudioContextRef.current.state === 'suspended') await outputAudioContextRef.current.resume();

      // Get the ACTUAL sample rate the browser gave us
      const actualInputSampleRate = inputAudioContextRef.current.sampleRate;
      
      // Setup Analysers
      const inAnalyser = inputAudioContextRef.current.createAnalyser();
      inAnalyser.fftSize = 256;
      setInputAnalyser(inAnalyser);

      const outAnalyser = outputAudioContextRef.current.createAnalyser();
      outAnalyser.fftSize = 256;
      setOutputAnalyser(outAnalyser);

      // Get Microphone Stream
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const sessionPromise = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-09-2025',
        callbacks: {
          onopen: () => {
            console.log('Gemini Live Session Opened');
            setIsConnected(true);
            setIsConnecting(false);
            
            // Setup Input Streaming
            if (!inputAudioContextRef.current) return;
            
            const source = inputAudioContextRef.current.createMediaStreamSource(stream);
            // Buffer size 4096 gives ~85ms latency at 48k, ~250ms at 16k
            const processor = inputAudioContextRef.current.createScriptProcessor(4096, 1, 1);
            scriptProcessorRef.current = processor;
            
            source.connect(inAnalyser);
            inAnalyser.connect(processor);
            processor.connect(inputAudioContextRef.current.destination);

            processor.onaudioprocess = (e) => {
              if (!isMicOn || !isConnectedRef.current) return; 
              
              const inputData = e.inputBuffer.getChannelData(0);
              
              // CRITICAL: Downsample to 16000Hz before creating blob.
              // This fixes "Network Error" caused by flooding the API with 48kHz data.
              const downsampledData = downsampleTo16k(inputData, actualInputSampleRate);
              
              const pcmBlob = createPcmBlob(downsampledData, INPUT_TARGET_SAMPLE_RATE);
              
              // We rely on the closed-over sessionPromise, but check isConnectedRef to stop sending if disconnected
              sessionPromise.then((session) => {
                 if (!isConnectedRef.current) return;
                 try {
                    session.sendRealtimeInput({ media: pcmBlob });
                 } catch (err) {
                    console.error("Error sending input", err);
                 }
              }).catch(e => {
                  console.error("Session promise error", e);
                  disconnect();
                  setError("Connection lost.");
              });
            };
          },
          onmessage: async (msg: LiveServerMessage) => {
            // Check for Tool Calls (The Summary)
            if (msg.toolCall) {
                const call = msg.toolCall.functionCalls.find(fc => fc.name === 'saveInterviewSummary');
                if (call) {
                    const args = call.args as any;
                    setSummary({
                        score: args.score,
                        feedback: args.feedback,
                        areasForImprovement: args.areasForImprovement,
                        date: new Date().toLocaleDateString(),
                        jobRole: userContext.targetJob
                    });
                    setShowSummaryModal(true);
                    
                    // We can disconnect now that we have the summary
                    disconnect(); 
                    return;
                }
            }

            // Handle Audio Output
            const audioData = msg.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;
            if (audioData && outputAudioContextRef.current && outputAudioContextRef.current.state !== 'closed') {
                const ctx = outputAudioContextRef.current;
                const buffer = await decodeAudioData(
                    base64ToUint8Array(audioData),
                    ctx,
                    OUTPUT_SAMPLE_RATE
                );
                
                nextStartTimeRef.current = Math.max(nextStartTimeRef.current, ctx.currentTime);
                
                const source = ctx.createBufferSource();
                source.buffer = buffer;
                source.connect(outAnalyser!); 
                outAnalyser!.connect(ctx.destination);
                
                source.start(nextStartTimeRef.current);
                nextStartTimeRef.current += buffer.duration;
                
                sourcesRef.current.add(source);
                source.onended = () => sourcesRef.current.delete(source);
            }

            if (msg.serverContent?.interrupted) {
                sourcesRef.current.forEach(s => s.stop());
                sourcesRef.current.clear();
                nextStartTimeRef.current = 0;
            }
          },
          onclose: () => {
            console.log('Session closed');
            disconnect();
          },
          onerror: (err) => {
            console.error('Session error', err);
            setError("Connection failed. Please check your internet or try again.");
            disconnect();
          }
        },
        config: {
          responseModalities: [Modality.AUDIO],
          tools: [summaryTool],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } }
          },
          systemInstruction: `You are a strict but helpful English interview coach for a ${userContext.targetJob}.
          Rules:
          1. Ask short, relevant interview questions.
          2. Listen for grammar/pronunciation mistakes.
          3. Correct mistakes immediately and verbally.
          4. IMPORTANT: If the user says "End interview" or indicates they are done, you MUST call the 'saveInterviewSummary' tool with their score and feedback.`
        }
      });
      
      sessionRef.current = await sessionPromise;

    } catch (e: any) {
      console.error(e);
      let errorMessage = "Failed to start interview.";
      if (e.message?.includes("Permission denied")) {
        errorMessage = "Microphone access denied. Please allow permissions.";
      } else if (e.message?.includes("Network")) {
        errorMessage = "Network error. Connection dropped immediately.";
      }
      setError(errorMessage);
      setIsConnecting(false);
      disconnect();
    }
  };

  const handleEndCall = () => {
    if (!isConnected) {
        onEndSession();
        return;
    }

    setIsEnding(true);
    // Send a text signal to the model to trigger the summary tool
    if (sessionRef.current) {
        try {
             // We use 'content' to send text input in the session
             sessionRef.current.sendRealtimeInput({
                content: [{ parts: [{ text: "The interview is over. Please evaluate my performance now and call the saveInterviewSummary function." }] }] 
             });
             
             // Set a timeout safety net: if model doesn't reply with tool call in 6s, disconnect
             setTimeout(() => {
                 if (isConnectedRef.current) disconnect();
             }, 6000);

        } catch (e) {
            console.error("Error sending end signal", e);
            disconnect();
        }
    } else {
        disconnect();
    }
  };

  const saveToLocalStorage = () => {
      if (!summary) return;
      
      try {
          const existing = localStorage.getItem('fluentHire_history');
          const history = existing ? JSON.parse(existing) : [];
          history.push(summary);
          localStorage.setItem('fluentHire_history', JSON.stringify(history));
          onEndSession();
      } catch (e) {
          console.error("Failed to save", e);
      }
  };

  useEffect(() => {
    return () => disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex flex-col h-full bg-white rounded-2xl shadow-xl overflow-hidden relative">
      
      {/* Summary Modal */}
      {showSummaryModal && summary && (
          <div className="absolute inset-0 z-[60] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden animate-fade-in">
                  <div className="bg-indigo-600 p-6 text-white text-center">
                      <Star className="w-12 h-12 mx-auto mb-2 text-yellow-300 fill-yellow-300" />
                      <h2 className="text-2xl font-bold">Interview Complete</h2>
                      <p className="text-indigo-100">Here is your performance report</p>
                  </div>
                  
                  <div className="p-8 space-y-6">
                      <div className="flex justify-between items-center bg-slate-50 p-4 rounded-xl">
                          <span className="text-slate-600 font-semibold">Overall Score</span>
                          <span className={`text-3xl font-bold ${summary.score >= 80 ? 'text-green-500' : summary.score >= 60 ? 'text-amber-500' : 'text-red-500'}`}>
                              {summary.score}/100
                          </span>
                      </div>

                      <div>
                          <h4 className="font-semibold text-slate-800 mb-2 flex items-center gap-2">
                              <Bot size={18} className="text-indigo-500" /> Feedback
                          </h4>
                          <p className="text-slate-600 text-sm leading-relaxed">{summary.feedback}</p>
                      </div>

                      <div>
                          <h4 className="font-semibold text-slate-800 mb-2 flex items-center gap-2">
                              <TrendingUp size={18} className="text-indigo-500" /> Areas for Improvement
                          </h4>
                          <ul className="space-y-2">
                              {summary.areasForImprovement.map((area, idx) => (
                                  <li key={idx} className="flex items-start gap-2 text-sm text-slate-600">
                                      <AlertCircle size={14} className="mt-0.5 text-amber-500 shrink-0" />
                                      {area}
                                  </li>
                              ))}
                          </ul>
                      </div>

                      <div className="flex gap-3 pt-4">
                          <button 
                              onClick={onEndSession} // Just close, don't save
                              className="flex-1 px-4 py-3 rounded-xl font-semibold text-slate-500 hover:bg-slate-50 transition-colors"
                          >
                              Discard
                          </button>
                          <button 
                              onClick={saveToLocalStorage}
                              className="flex-1 px-4 py-3 rounded-xl font-semibold bg-indigo-600 text-white hover:bg-indigo-700 shadow-lg hover:shadow-indigo-200 transition-all flex items-center justify-center gap-2"
                          >
                              <Save size={18} />
                              Save & Exit
                          </button>
                      </div>
                  </div>
              </div>
          </div>
      )}

      {/* Header */}
      <div className="bg-indigo-600 p-4 text-white flex justify-between items-center">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
             <div className={`w-3 h-3 rounded-full ${isConnected ? 'bg-green-400 animate-pulse' : 'bg-slate-400'}`} />
             Live Interview Simulation
          </h2>
          <p className="text-indigo-100 text-sm">{userContext.targetJob} • {userContext.difficulty}</p>
        </div>
        <button 
          onClick={handleEndCall}
          className="bg-red-500 hover:bg-red-600 p-2 rounded-full transition-colors"
          title="End Call"
        >
          <PhoneOff size={20} />
        </button>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden relative">
        
        {/* Connection Overlay */}
        {!isConnected && !showSummaryModal && (
            <div className="absolute inset-0 z-50 bg-white/90 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center">
                {isConnecting ? (
                    <>
                        <Loader2 className="w-16 h-16 text-indigo-600 animate-spin mb-4" />
                        <h3 className="text-xl font-bold text-slate-800">Connecting to AI Interviewer...</h3>
                        <p className="text-slate-500 mt-2">Establishing secure audio channel</p>
                    </>
                ) : (
                    <>
                        <div className="w-20 h-20 bg-indigo-100 rounded-full flex items-center justify-center mb-6">
                            <Bot className="w-10 h-10 text-indigo-600" />
                        </div>
                        <h3 className="text-2xl font-bold text-slate-800 mb-2">Ready for your interview?</h3>
                        <p className="text-slate-500 max-w-md mb-8">
                            The AI will ask you questions relevant to the <strong>{userContext.targetJob}</strong> role. 
                            Speak clearly, and the AI will verbally correct your grammar and pronunciation in real-time.
                        </p>
                        
                        {error && (
                            <div className="bg-red-50 text-red-600 px-4 py-3 rounded-lg mb-6 flex items-center gap-2">
                                <span>⚠️ {error}</span>
                            </div>
                        )}

                        <button 
                            onClick={connectToGemini}
                            className="bg-indigo-600 hover:bg-indigo-700 text-white text-lg font-bold px-8 py-4 rounded-full shadow-lg hover:shadow-indigo-200 transition-all flex items-center gap-2 transform hover:-translate-y-1"
                        >
                            <Play size={24} fill="currentColor" />
                            Start Interview
                        </button>
                    </>
                )}
            </div>
        )}

        {/* Visualizer & Controls (Left) */}
        <div className="flex-1 p-6 flex flex-col items-center justify-center bg-slate-50 border-r border-slate-100">
          <div className="w-full max-w-md space-y-8">
              <div className="text-center space-y-2">
                <div className="w-24 h-24 bg-indigo-100 rounded-full flex items-center justify-center mx-auto mb-4 border-4 border-indigo-50 shadow-inner">
                    <Bot size={48} className="text-indigo-600" />
                </div>
                <h3 className="text-lg font-semibold text-slate-800">AI Interviewer</h3>
                <div className="h-24 w-full bg-white rounded-xl shadow-sm border border-slate-100 p-2">
                   {outputAnalyser && <AudioVisualizer analyser={outputAnalyser} isActive={true} barColor="#4f46e5" />}
                </div>
              </div>

              <div className="text-center space-y-2">
                 <div className="h-24 w-full bg-white rounded-xl shadow-sm border border-slate-100 p-2">
                    {inputAnalyser && <AudioVisualizer analyser={inputAnalyser} isActive={isMicOn} barColor="#22c55e" />}
                 </div>
                 <div className="flex justify-center gap-4 mt-6">
                    <button 
                        onClick={() => setIsMicOn(!isMicOn)}
                        disabled={!isConnected}
                        className={`p-4 rounded-full transition-all ${isMicOn && isConnected ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-200 ring-4 ring-indigo-50' : 'bg-slate-200 text-slate-500'}`}
                        title={isMicOn ? "Mute Microphone" : "Unmute Microphone"}
                    >
                        {isMicOn ? <Mic size={28} /> : <MicOff size={28} />}
                    </button>
                 </div>
                 <p className="text-sm text-slate-400 mt-2 font-medium">
                     {isEnding ? (
                         <span className="flex items-center gap-2 justify-center text-indigo-600">
                             <Loader2 size={16} className="animate-spin" /> Generating Summary...
                         </span>
                     ) : isMicOn ? "Microphone Active" : "Microphone Muted"}
                 </p>
              </div>
            </div>
        </div>

        {/* Real-time Transcript (Right) */}
        <div className="w-full md:w-96 bg-white flex flex-col h-[50vh] md:h-auto border-t md:border-t-0 md:border-l border-slate-100">
            <div className="p-3 border-b border-slate-100 bg-slate-50 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Live Transcript (Audio Only)
            </div>
            <div className="flex-1 overflow-y-auto p-8 space-y-4 scrollbar-hide flex flex-col items-center justify-center text-center">
                <div className="w-12 h-12 bg-slate-100 rounded-full flex items-center justify-center mb-4">
                    <Mic className="text-slate-300" />
                </div>
                <h4 className="text-slate-800 font-medium">Voice-Only Mode</h4>
                <p className="text-slate-400 text-sm leading-relaxed">
                   To replicate a real phone or video interview, text transcripts are hidden. 
                   <br/><br/>
                   Focus on listening. The AI will correct you <strong>verbally</strong> instantly if you make a mistake.
                </p>
                <div className="mt-8 p-4 bg-indigo-50 rounded-lg text-sm text-indigo-800">
                    <p className="font-semibold mb-1">💡 Pro Tip:</p>
                    When you are done, click the red <strong>End Call</strong> button to get your performance score.
                </div>
            </div>
        </div>
      </div>
    </div>
  );
};