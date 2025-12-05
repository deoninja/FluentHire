import React, { useState } from 'react';
import { AppMode, UserContext } from './types';
import { LiveConversation } from './components/LiveConversation';
import { GrammarTrainer } from './components/GrammarTrainer';
import { PronunciationCoach } from './components/PronunciationCoach';
import { HistoryView } from './components/HistoryView';
import { Mic2, BookA, Activity, Briefcase, GraduationCap, History as HistoryIcon } from 'lucide-react';

const App: React.FC = () => {
  const [mode, setMode] = useState<AppMode>(AppMode.ONBOARDING);
  const [context, setContext] = useState<UserContext>({
    targetJob: '',
    difficulty: 'Intermediate'
  });

  const handleStart = (job: string, diff: 'Beginner' | 'Intermediate' | 'Advanced') => {
    setContext({ targetJob: job, difficulty: diff });
    setMode(AppMode.LIVE_INTERVIEW); // Default start
  };

  // Render Onboarding
  if (mode === AppMode.ONBOARDING) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-indigo-600 to-purple-700 flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl shadow-2xl p-8 max-w-lg w-full">
          <div className="text-center mb-8">
            <div className="bg-indigo-100 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4">
              <GraduationCap className="text-indigo-600" size={32} />
            </div>
            <h1 className="text-3xl font-bold text-slate-800 mb-2">FluentHire AI</h1>
            <p className="text-slate-500">Master your English interview skills with real-time AI coaching.</p>
          </div>

          <form 
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.target as HTMLFormElement;
              const job = (form.elements.namedItem('job') as HTMLInputElement).value;
              const diff = (form.elements.namedItem('difficulty') as HTMLSelectElement).value as any;
              if(job) handleStart(job, diff);
            }}
            className="space-y-6"
          >
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Target Job Title</label>
              <div className="relative">
                <Briefcase className="absolute left-3 top-3 text-slate-400" size={20} />
                <input 
                  name="job"
                  type="text" 
                  placeholder="e.g. Software Engineer, Marketing Manager" 
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none transition-all"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Current English Level</label>
              <select 
                name="difficulty"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none bg-white"
              >
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
            </div>

            <button 
              type="submit"
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-4 rounded-xl shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-0.5"
            >
              Start Learning Journey
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Main Dashboard Layout
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row">
      
      {/* Sidebar Navigation */}
      <div className="md:w-64 bg-white border-r border-slate-200 flex flex-col">
        <div className="p-6 border-b border-slate-100">
           <h1 className="font-bold text-xl text-indigo-700 flex items-center gap-2">
             <GraduationCap /> FluentHire
           </h1>
           <p className="text-xs text-slate-400 mt-1 uppercase tracking-wider font-semibold">
              {context.targetJob}
           </p>
        </div>
        
        <nav className="flex-1 p-4 space-y-2">
          <NavButton 
            active={mode === AppMode.LIVE_INTERVIEW} 
            onClick={() => setMode(AppMode.LIVE_INTERVIEW)}
            icon={<Mic2 size={20} />}
            label="Live Interview"
          />
          <NavButton 
            active={mode === AppMode.GRAMMAR_DRILL} 
            onClick={() => setMode(AppMode.GRAMMAR_DRILL)}
            icon={<BookA size={20} />}
            label="Grammar Drills"
          />
          <NavButton 
            active={mode === AppMode.PRONUNCIATION} 
            onClick={() => setMode(AppMode.PRONUNCIATION)}
            icon={<Activity size={20} />}
            label="Pronunciation"
          />
          <NavButton 
            active={mode === AppMode.HISTORY} 
            onClick={() => setMode(AppMode.HISTORY)}
            icon={<HistoryIcon size={20} />}
            label="History"
          />
        </nav>

        <div className="p-4 border-t border-slate-100">
           <button 
             onClick={() => setMode(AppMode.ONBOARDING)}
             className="text-sm text-slate-500 hover:text-slate-800 transition-colors w-full text-left px-4 py-2"
           >
             Change Settings
           </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 p-4 md:p-8 overflow-auto">
        {mode === AppMode.LIVE_INTERVIEW && (
          <div className="h-[calc(100vh-4rem)]">
             <LiveConversation 
                userContext={context} 
                onEndSession={() => {}} // Optional: Show summary modal
             />
          </div>
        )}
        
        {mode === AppMode.GRAMMAR_DRILL && (
          <div className="h-full">
            <div className="mb-6">
               <h2 className="text-2xl font-bold text-slate-800">Grammar Mastery</h2>
               <p className="text-slate-500">Sharpen your professional communication skills.</p>
            </div>
            <GrammarTrainer userContext={context} />
          </div>
        )}

        {mode === AppMode.PRONUNCIATION && (
          <div className="h-full">
            <div className="mb-6">
               <h2 className="text-2xl font-bold text-slate-800">Pronunciation Coach</h2>
               <p className="text-slate-500">Perfect your accent and clarity for the big day.</p>
            </div>
            <PronunciationCoach userContext={context} />
          </div>
        )}

        {mode === AppMode.HISTORY && (
          <div className="h-full">
             <HistoryView />
          </div>
        )}
      </div>
    </div>
  );
};

const NavButton: React.FC<{ active: boolean; onClick: () => void; icon: React.ReactNode; label: string }> = ({ active, onClick, icon, label }) => (
  <button 
    onClick={onClick}
    className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium transition-all duration-200 ${
      active 
        ? 'bg-indigo-50 text-indigo-700 shadow-sm border border-indigo-100' 
        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
    }`}
  >
    {icon}
    {label}
  </button>
);

export default App;