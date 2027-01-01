import React, { useState } from 'react';
import { SolvedHistoryItem } from '../types';
import {
  Send,
  Check,
  Sparkles,
  RotateCcw,
  ArrowLeft,
  Flag,
  AlertTriangle,
  Share2,
} from 'lucide-react';

interface SolutionViewerProps {
  item: SolvedHistoryItem;
  currentCoins: number;
  isVip: boolean;
  openedFromHistory?: boolean;
  onAskFollowUp: (historyId: string, question: string) => Promise<void>;
  onReportAnswer: (requestId: string, reason: string, notes: string) => Promise<void>;
  onScanAnother: () => void;
  onBackToDashboard: () => void;
}

type TutorDepthTab = 'steps' | 'concept' | 'practice';

export const SolutionViewer: React.FC<SolutionViewerProps> = ({
  item,
  openedFromHistory = false,
  onAskFollowUp,
  onReportAnswer,
  onScanAnother,
  onBackToDashboard,
}) => {
  const [followUpText, setFollowUpText] = useState('');
  const [isAsking, setIsAsking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [activeTutorTab, setActiveTutorTab] = useState<TutorDepthTab>('steps');

  const [selectedOptions, setSelectedOptions] = useState<Record<number, string>>({});

  const [showReportForm, setShowReportForm] = useState(false);
  const [reportNotes, setReportNotes] = useState('');
  const [reportSent, setReportSent] = useState(false);

  const { result } = item;
  const practiceQuestions = result.similarPractice || [];

  const handleCopySolution = () => {
    const stepsText = result.steps
      .map((s) => `${s.stepNumber}. ${s.title}: ${s.explanation}`)
      .join('\n');
    const summary = `Soal (${result.subject} - ${item.educationGrade}):\n${result.detectedQuestion}\n\nJawaban Singkat:\n${result.shortAnswer}\n\nLangkah Pembahasan:\n${stepsText}\n\nRingkasan Konsep:\n${result.conceptSummary || result.tutorTip}`;
    navigator.clipboard.writeText(summary);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleFollowUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!followUpText.trim() || isAsking) return;
    setIsAsking(true);
    try {
      await onAskFollowUp(item.id, followUpText.trim());
      setFollowUpText('');
    } finally {
      setIsAsking(false);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onReportAnswer(item.requestId || item.id, 'Masukan Siswa', reportNotes);
    setReportSent(true);
    setTimeout(() => {
      setShowReportForm(false);
    }, 1500);
  };

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackToDashboard}
          aria-label="Kembali"
          className="w-10 h-10 rounded-full bg-white border border-slate-200/80 flex items-center justify-center text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="text-center">
          <h2 className="text-base font-extrabold text-slate-950 font-display">
            Pembahasan Soal
          </h2>
          <p className="text-xs text-slate-500">
            {result.subject} · {item.educationGrade}
            {openedFromHistory ? ' · Tersimpan' : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={handleCopySolution}
          title="Salin Pembahasan"
          className="w-10 h-10 rounded-full bg-white border border-slate-200/80 flex items-center justify-center text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer"
        >
          {copied ? (
            <Check className="w-4 h-4 text-emerald-600" />
          ) : (
            <Share2 className="w-4 h-4" />
          )}
        </button>
      </div>

      {/* Main Card */}
      <div className="rounded-[28px] bg-white border border-slate-200/90 shadow-xs p-5 sm:p-6 space-y-5">
        {/* Question Box */}
        <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/70 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-400">Soal</span>
            <button
              type="button"
              onClick={onScanAnother}
              className="text-xs font-bold text-emerald-700 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Tanya Soal Lain</span>
            </button>
          </div>
          <p className="text-xs sm:text-sm font-bold text-slate-900 font-mono leading-relaxed">
            {result.detectedQuestion}
          </p>
          {item.croppedImageDataUrl && (
            <img
              src={item.croppedImageDataUrl}
              alt="Foto Soal"
              className="max-h-24 rounded-xl border border-slate-200 object-contain mt-1.5"
            />
          )}
        </div>

        {(result.ocrConfidence === 'LOW' || result.ocrUncertaintyNote) && (
          <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200/80 text-xs text-amber-950 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              {result.ocrUncertaintyNote ||
                'Pastikan teks soal di atas sudah sesuai dengan soal PR kamu.'}
            </span>
          </div>
        )}

        {/* Highlighted Final Answer */}
        <div className="p-4 rounded-2xl bg-[#EAF7DF] border border-[#CBE8B5] space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-emerald-900 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
              <span>Jawabannya adalah:</span>
            </span>
            <button
              type="button"
              onClick={() => setShowReportForm((v) => !v)}
              className="text-[11px] font-semibold text-slate-500 hover:text-rose-700 flex items-center gap-1 cursor-pointer"
            >
              <Flag className="w-3 h-3" />
              <span>Koreksi</span>
            </button>
          </div>
          <div className="font-mono text-sm sm:text-base font-extrabold text-slate-950 whitespace-pre-wrap leading-relaxed">
            {result.shortAnswer}
          </div>
        </div>

        {showReportForm && (
          <form
            onSubmit={handleReportSubmit}
            className="p-3 rounded-2xl bg-rose-50/70 border border-rose-200 flex items-center gap-2"
          >
            {reportSent ? (
              <p className="text-xs font-bold text-emerald-800">✓ Masukan terkirim!</p>
            ) : (
              <>
                <input
                  type="text"
                  value={reportNotes}
                  onChange={(e) => setReportNotes(e.target.value)}
                  placeholder="Tulis bagian yang kurang tepat..."
                  className="flex-1 min-h-[36px] px-3 py-1 rounded-xl border border-slate-200 bg-white text-xs"
                />
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-full bg-rose-600 text-white text-xs font-bold cursor-pointer"
                >
                  Kirim
                </button>
              </>
            )}
          </form>
        )}

        {/* Clean 3-Tab Switcher for Steps / Concept / Practice */}
        <div className="grid grid-cols-3 gap-1.5 bg-[#F4F5F6] p-1 rounded-full">
          <button
            type="button"
            onClick={() => setActiveTutorTab('steps')}
            className={`min-h-[36px] rounded-full text-xs font-extrabold transition-all cursor-pointer ${
              activeTutorTab === 'steps'
                ? 'bg-white text-slate-950 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Langkah ({result.steps.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTutorTab('concept')}
            className={`min-h-[36px] rounded-full text-xs font-extrabold transition-all cursor-pointer ${
              activeTutorTab === 'concept'
                ? 'bg-white text-slate-950 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Konsep
          </button>
          <button
            type="button"
            onClick={() => setActiveTutorTab('practice')}
            className={`min-h-[36px] rounded-full text-xs font-extrabold transition-all cursor-pointer ${
              activeTutorTab === 'practice'
                ? 'bg-white text-slate-950 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Latihan ({practiceQuestions.length})
          </button>
        </div>

        {/* TAB 1: STEPS */}
        {activeTutorTab === 'steps' && (
          <div className="space-y-3 pt-1">
            {result.steps.map((step) => (
              <div
                key={step.stepNumber}
                className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/70 space-y-1"
              >
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#8CE94B] text-slate-950 font-mono font-extrabold text-[11px] flex items-center justify-center shrink-0">
                    {step.stepNumber}
                  </span>
                  <h4 className="text-xs sm:text-sm font-extrabold text-slate-950">
                    {step.title}
                  </h4>
                </div>
                <p className="pl-7 text-xs sm:text-sm text-slate-700 font-mono leading-relaxed whitespace-pre-wrap">
                  {step.explanation}
                </p>
              </div>
            ))}
          </div>
        )}

        {/* TAB 2: CONCEPT */}
        {activeTutorTab === 'concept' && (
          <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 space-y-1.5 text-xs sm:text-sm text-slate-800">
            <strong className="font-extrabold text-slate-950 block">
              Intisari Konsep &amp; Cara Cepat
            </strong>
            <p className="leading-relaxed">
              {result.conceptSummary ||
                result.tutorTip ||
                'Pahami pola langkah di atas agar kamu bisa menyelesaikan soal sejenis saat ujian.'}
            </p>
          </div>
        )}

        {/* TAB 3: PRACTICE QUIZ */}
        {activeTutorTab === 'practice' && (
          <div className="space-y-3 pt-1">
            {practiceQuestions.length === 0 ? (
              <p className="text-xs text-slate-500">Belum ada soal latihan tambahan.</p>
            ) : (
              practiceQuestions.map((pq, qIdx) => {
                const chosen = selectedOptions[qIdx];
                const isAnswered = Boolean(chosen);
                const isCorrect =
                  chosen &&
                  (chosen === pq.correctAnswer ||
                    chosen.startsWith(pq.correctAnswer.slice(0, 2)));

                return (
                  <div
                    key={qIdx}
                    className="p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 space-y-2.5"
                  >
                    <p className="text-xs sm:text-sm font-extrabold text-slate-950">
                      Latihan {qIdx + 1}: {pq.question}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {pq.options.map((opt, oIdx) => {
                        const selected = chosen === opt;
                        return (
                          <button
                            key={oIdx}
                            type="button"
                            onClick={() =>
                              setSelectedOptions((prev) => ({ ...prev, [qIdx]: opt }))
                            }
                            className={`min-h-[40px] px-3 py-2 rounded-xl text-left text-xs font-bold border transition-all cursor-pointer ${
                              selected
                                ? isCorrect
                                  ? 'bg-[#EAF7DF] border-emerald-600 text-slate-950'
                                  : 'bg-rose-50 border-rose-400 text-rose-950'
                                : 'bg-white hover:bg-slate-50 border-slate-200/80 text-slate-800'
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {isAnswered && (
                      <div
                        className={`p-3 rounded-xl text-xs ${
                          isCorrect
                            ? 'bg-emerald-50 text-emerald-950 border border-emerald-200'
                            : 'bg-amber-50 text-amber-950 border border-amber-200'
                        }`}
                      >
                        <p className="font-extrabold">
                          {isCorrect
                            ? '✓ Jawaban Benar!'
                            : `Jawaban yang tepat: ${pq.correctAnswer}`}
                        </p>
                        <p className="mt-0.5 text-slate-700">{pq.explanation}</p>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Follow-up Q&A History */}
        {item.followUps && item.followUps.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-slate-100">
            {item.followUps.map((f, idx) => (
              <div
                key={idx}
                className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/70 space-y-1 text-xs"
              >
                <p className="font-bold text-emerald-800">Kamu: &ldquo;{f.question}&rdquo;</p>
                <p className="text-slate-800 leading-relaxed whitespace-pre-wrap">
                  <strong className="text-slate-950">Tutor AI:</strong> {f.answer}
                </p>
              </div>
            ))}
          </div>
        )}

        {/* Simple Follow-Up Input */}
        <form
          onSubmit={handleFollowUpSubmit}
          className="rounded-full bg-[#F4F5F6] border border-slate-200/80 p-1.5 pl-4 flex items-center gap-2"
        >
          <input
            type="text"
            value={followUpText}
            onChange={(e) => setFollowUpText(e.target.value)}
            placeholder="Masih bingung? Tanyakan langkah di atas (Gratis)..."
            className="flex-1 min-h-[36px] bg-transparent text-xs sm:text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isAsking || !followUpText.trim()}
            aria-label="Kirim pertanyaan lanjutan"
            className="w-9 h-9 rounded-full study-green-btn flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
          >
            <Send className="w-3.5 h-3.5 text-slate-950" />
          </button>
        </form>
      </div>
    </div>
  );
};
