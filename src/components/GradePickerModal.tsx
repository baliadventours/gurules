import React, { useState } from 'react';
import { Check, X } from 'lucide-react';
import { GRADE_PICKER_GROUPS } from '../shared/curriculum.ts';
import type { EducationStage } from '../shared/types.ts';

interface GradePickerModalProps {
  isOpen: boolean;
  selectedGrade: string;
  onSelect: (grade: string) => void;
  onClose: () => void;
}

export const GradePickerModal: React.FC<GradePickerModalProps> = ({
  isOpen,
  selectedGrade,
  onSelect,
  onClose,
}) => {
  const initialStage: EducationStage = (() => {
    const lower = selectedGrade.toLowerCase();
    if (lower.includes('sd')) return 'SD';
    if (lower.includes('smk')) return 'SMK';
    if (lower.includes('sma')) return 'SMA';
    return 'SMP';
  })();

  const [activeStage, setActiveStage] = useState<EducationStage>(initialStage);

  if (!isOpen) return null;

  const currentGroup =
    GRADE_PICKER_GROUPS.find((g) => g.stage === activeStage) ?? GRADE_PICKER_GROUPS[1];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#182233]/45 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Pilih kelas kamu"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-[28px] bg-[#FFFFFF] p-6 shadow-2xl ring-1 ring-[#E7E2D8] sm:rounded-[28px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#DDD6C8] sm:hidden" />

        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold text-[#182233]">
            Pilih Kelas Kamu
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pemilih kelas"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-2xl text-[#5B6472] hover:bg-[#F5F2EB]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Stage segmented tabs */}
        <div className="mt-4 grid grid-cols-4 gap-1.5 rounded-2xl bg-[#F5F2EB] p-1.5">
          {GRADE_PICKER_GROUPS.map((group) => {
            const active = group.stage === activeStage;
            return (
              <button
                key={group.stage}
                type="button"
                onClick={() => setActiveStage(group.stage)}
                className={`min-h-[40px] rounded-xl text-sm font-bold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#182233] text-white shadow-xs'
                    : 'text-[#5B6472] hover:text-[#182233]'
                }`}
              >
                {group.stage}
              </button>
            );
          })}
        </div>

        <p className="mt-4 text-xs font-semibold text-[#5B6472]">
          {currentGroup.title} · {currentGroup.subtitle}
        </p>

        {/* Grade grid */}
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {currentGroup.options.map((option) => {
            const isSelected =
              selectedGrade.trim().toLowerCase() === option.toLowerCase();
            return (
              <button
                key={option}
                type="button"
                onClick={() => {
                  onSelect(option);
                  onClose();
                }}
                className={`playful-press flex min-h-[50px] items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-sm font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  isSelected
                    ? 'border-[#F97316] bg-[#FFF7ED] text-[#C2410C]'
                    : 'border-[#F3DFC8] bg-[#FFFDF9] text-[#182233] hover:border-[#F97316] hover:bg-white'
                }`}
              >
                <span>{option}</span>
                {isSelected && <Check className="h-4 w-4 shrink-0 text-[#F97316]" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
