import React, { useState, useEffect } from 'react';
import { UserContext, QuizQuestion } from '../types';
import { generateGrammarQuiz } from '../services/geminiService';
import { CheckCircle, XCircle, RefreshCw, BookOpen, ChevronRight } from 'lucide-react';

interface GrammarTrainerProps {
  userContext: UserContext;
}

export const GrammarTrainer: React.FC<GrammarTrainerProps> = ({ userContext }) => {
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [showExplanation, setShowExplanation] = useState(false);
  const [score, setScore] = useState(0);

  const loadQuiz = async () => {
    setLoading(true);
    setQuestions([]);
    setCurrentQuestionIndex(0);
    setScore(0);
    setSelectedAnswer(null);
    setShowExplanation(false);
    
    try {
      const data = await generateGrammarQuiz(userContext.targetJob, userContext.difficulty);
      setQuestions(data);
    } catch (error) {
      console.error(error);
      // Fallback or error toast here
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQuiz();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userContext]);

  const handleAnswer = (index: number) => {
    if (selectedAnswer !== null) return; // Prevent changing answer
    setSelectedAnswer(index);
    setShowExplanation(true);
    if (index === questions[currentQuestionIndex].correctAnswer) {
      setScore(s => s + 1);
    }
  };

  const nextQuestion = () => {
    if (currentQuestionIndex < questions.length - 1) {
      setCurrentQuestionIndex(prev => prev + 1);
      setSelectedAnswer(null);
      setShowExplanation(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-full min-h-[400px]">
        <RefreshCw className="w-10 h-10 text-indigo-600 animate-spin mb-4" />
        <p className="text-slate-600 font-medium">Generating custom grammar questions for {userContext.targetJob}...</p>
      </div>
    );
  }

  if (questions.length === 0) return null;

  const question = questions[currentQuestionIndex];
  const isLastQuestion = currentQuestionIndex === questions.length - 1;

  return (
    <div className="max-w-3xl mx-auto p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-indigo-50 overflow-hidden">
        {/* Header */}
        <div className="bg-slate-50 p-6 border-b border-slate-100 flex justify-between items-center">
            <div>
                <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
                    <BookOpen className="text-indigo-600" size={24} />
                    Grammar Challenge
                </h2>
                <p className="text-sm text-slate-500 mt-1">Question {currentQuestionIndex + 1} of {questions.length}</p>
            </div>
            <div className="bg-indigo-100 text-indigo-700 px-4 py-1 rounded-full text-sm font-bold">
                Score: {score}
            </div>
        </div>

        {/* Content */}
        <div className="p-8">
            <h3 className="text-xl font-medium text-slate-800 mb-6 leading-relaxed">
                {question.question}
            </h3>

            <div className="space-y-3">
                {question.options.map((option, idx) => {
                    const isSelected = selectedAnswer === idx;
                    const isCorrect = question.correctAnswer === idx;
                    const showResult = selectedAnswer !== null;
                    
                    let btnClass = "w-full text-left p-4 rounded-xl border-2 transition-all duration-200 flex justify-between items-center ";
                    
                    if (!showResult) {
                        btnClass += "border-slate-200 hover:border-indigo-300 hover:bg-indigo-50";
                    } else {
                        if (isCorrect) btnClass += "border-green-500 bg-green-50 text-green-900";
                        else if (isSelected && !isCorrect) btnClass += "border-red-500 bg-red-50 text-red-900";
                        else btnClass += "border-slate-100 text-slate-400";
                    }

                    return (
                        <button 
                            key={idx}
                            onClick={() => handleAnswer(idx)}
                            disabled={showResult}
                            className={btnClass}
                        >
                            <span className="font-medium">{option}</span>
                            {showResult && isCorrect && <CheckCircle size={20} className="text-green-600" />}
                            {showResult && isSelected && !isCorrect && <XCircle size={20} className="text-red-600" />}
                        </button>
                    );
                })}
            </div>

            {/* Explanation Area */}
            {showExplanation && (
                <div className="mt-8 animate-fade-in">
                    <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-5 mb-6">
                        <h4 className="font-semibold text-indigo-900 mb-2 flex items-center gap-2">
                            💡 Feedback
                        </h4>
                        <p className="text-indigo-800">{question.explanation}</p>
                    </div>
                    
                    <div className="flex justify-end">
                        {isLastQuestion ? (
                             <button 
                                onClick={loadQuiz}
                                className="bg-slate-800 text-white px-6 py-3 rounded-lg font-semibold hover:bg-slate-900 transition-colors flex items-center gap-2"
                             >
                                <RefreshCw size={18} />
                                Start New Quiz
                             </button>
                        ) : (
                            <button 
                                onClick={nextQuestion}
                                className="bg-indigo-600 text-white px-6 py-3 rounded-lg font-semibold hover:bg-indigo-700 transition-colors flex items-center gap-2"
                            >
                                Next Question
                                <ChevronRight size={18} />
                            </button>
                        )}
                    </div>
                </div>
            )}
        </div>
      </div>
    </div>
  );
};
