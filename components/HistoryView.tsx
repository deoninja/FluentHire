import React, { useEffect, useState } from 'react';
import { InterviewSummary } from '../types';
import { Clock, Star, TrendingUp, AlertCircle, Bot, Calendar, Trash2, X, ChevronRight } from 'lucide-react';

export const HistoryView: React.FC = () => {
  const [history, setHistory] = useState<InterviewSummary[]>([]);
  const [selectedSummary, setSelectedSummary] = useState<InterviewSummary | null>(null);

  useEffect(() => {
    try {
      const stored = localStorage.getItem('fluentHire_history');
      if (stored) {
        setHistory(JSON.parse(stored).reverse()); // Newest first
      }
    } catch (e) {
      console.error("Failed to load history", e);
    }
  }, []);

  const clearHistory = () => {
    if (confirm("Are you sure you want to clear your interview history?")) {
      localStorage.removeItem('fluentHire_history');
      setHistory([]);
    }
  };

  return (
    <div className="max-w-4xl mx-auto h-full flex flex-col">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Clock className="text-indigo-600" />
            Interview History
          </h2>
          <p className="text-slate-500">Track your progress and review past feedback.</p>
        </div>
        {history.length > 0 && (
          <button 
            onClick={clearHistory}
            className="text-red-500 hover:text-red-700 hover:bg-red-50 px-3 py-2 rounded-lg transition-colors flex items-center gap-2 text-sm font-medium"
          >
            <Trash2 size={16} /> Clear History
          </button>
        )}
      </div>

      {history.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-slate-400 border-2 border-dashed border-slate-200 rounded-2xl p-12">
          <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mb-4">
            <Clock size={32} className="text-slate-300" />
          </div>
          <p className="text-lg font-medium text-slate-600">No interviews recorded yet</p>
          <p className="text-sm">Complete a Live Interview session to see your results here.</p>
        </div>
      ) : (
        <div className="grid gap-4 overflow-y-auto pb-20">
          {history.map((item, idx) => (
            <button
              key={idx}
              onClick={() => setSelectedSummary(item)}
              className="bg-white p-6 rounded-xl shadow-sm hover:shadow-md border border-slate-100 hover:border-indigo-200 transition-all text-left group w-full flex items-center justify-between"
            >
              <div className="flex items-center gap-6">
                 <div className={`w-16 h-16 rounded-full flex flex-col items-center justify-center border-4 ${item.score >= 80 ? 'border-green-100 bg-green-50 text-green-600' : item.score >= 60 ? 'border-amber-100 bg-amber-50 text-amber-600' : 'border-red-100 bg-red-50 text-red-600'}`}>
                    <span className="text-lg font-bold">{item.score}</span>
                 </div>
                 <div>
                    <h3 className="font-bold text-slate-800 text-lg mb-1">{item.jobRole}</h3>
                    <div className="flex items-center gap-4 text-sm text-slate-500">
                        <span className="flex items-center gap-1"><Calendar size={14} /> {item.date}</span>
                    </div>
                 </div>
              </div>
              <ChevronRight className="text-slate-300 group-hover:text-indigo-500 transition-colors" />
            </button>
          ))}
        </div>
      )}

      {/* Detail Modal */}
      {selectedSummary && (
        <div className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
           <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden flex flex-col max-h-[90vh]">
              <div className="bg-indigo-600 p-6 text-white flex justify-between items-start shrink-0">
                  <div>
                      <h2 className="text-2xl font-bold flex items-center gap-2">
                          <Star className="text-yellow-300 fill-yellow-300" /> 
                          Result Details
                      </h2>
                      <p className="text-indigo-100 opacity-90">{selectedSummary.jobRole} • {selectedSummary.date}</p>
                  </div>
                  <button onClick={() => setSelectedSummary(null)} className="text-white/80 hover:text-white hover:bg-white/10 p-1 rounded-full transition-colors">
                      <X size={24} />
                  </button>
              </div>
              
              <div className="p-8 overflow-y-auto">
                  <div className="flex justify-between items-center bg-slate-50 p-4 rounded-xl mb-6">
                      <span className="text-slate-600 font-semibold">Overall Score</span>
                      <span className={`text-3xl font-bold ${selectedSummary.score >= 80 ? 'text-green-500' : selectedSummary.score >= 60 ? 'text-amber-500' : 'text-red-500'}`}>
                          {selectedSummary.score}/100
                      </span>
                  </div>

                  <div className="mb-6">
                      <h4 className="font-semibold text-slate-800 mb-2 flex items-center gap-2">
                          <Bot size={18} className="text-indigo-500" /> AI Feedback
                      </h4>
                      <p className="text-slate-600 text-sm leading-relaxed bg-indigo-50 p-4 rounded-xl border border-indigo-100">
                        {selectedSummary.feedback}
                      </p>
                  </div>

                  <div>
                      <h4 className="font-semibold text-slate-800 mb-2 flex items-center gap-2">
                          <TrendingUp size={18} className="text-indigo-500" /> Areas for Improvement
                      </h4>
                      <ul className="space-y-2">
                          {selectedSummary.areasForImprovement.map((area, idx) => (
                              <li key={idx} className="flex items-start gap-3 text-sm text-slate-600 bg-slate-50 p-3 rounded-lg">
                                  <AlertCircle size={16} className="mt-0.5 text-amber-500 shrink-0" />
                                  {area}
                              </li>
                          ))}
                      </ul>
                  </div>
              </div>

              <div className="p-4 border-t border-slate-100 bg-slate-50 shrink-0 flex justify-end">
                  <button 
                      onClick={() => setSelectedSummary(null)}
                      className="px-6 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-semibold rounded-lg transition-colors"
                  >
                      Close
                  </button>
              </div>
           </div>
        </div>
      )}
    </div>
  );
};