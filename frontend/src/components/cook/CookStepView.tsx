import type { RecipeStep } from "../../api/recipes";
import { splitStepTimes } from "../../utils/stepTimers";

interface Props {
  step: RecipeStep;
  stepIndex: number;
  totalSteps: number;
  isLastStep: boolean;
  onPrev: () => void;
  onNext: () => void;
  onStartTimer: (label: string, seconds: number) => void;
}

export default function CookStepView({
  step,
  stepIndex,
  totalSteps,
  isLastStep,
  onPrev,
  onNext,
  onStartTimer,
}: Props) {
  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Progress dots */}
      <div className="flex items-center justify-between gap-4 mb-6">
        <span className="text-sm text-gray-400 tabular-nums flex-shrink-0">
          Step {stepIndex + 1} of {totalSteps}
        </span>
        <div className="flex gap-1 flex-1 max-w-72">
          {Array.from({ length: totalSteps }).map((_, i) => (
            <div
              key={i}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                i < stepIndex
                  ? "flex-1 bg-green-300"
                  : i === stepIndex
                  ? "flex-[2] bg-green-600"
                  : "flex-1 bg-gray-200"
              }`}
            />
          ))}
        </div>
      </div>

      {/* Step content */}
      <div className="flex-1 flex flex-col justify-center overflow-y-auto">
        <p className="text-gray-900 text-xl lg:text-2xl leading-relaxed lg:leading-relaxed mb-6 break-words">
          {splitStepTimes(step.description).map((part, i) => {
            const { text, seconds } = part;
            return seconds ? (
              <button
                key={i}
                onClick={() => onStartTimer(text, seconds)}
                title="Start a timer"
                aria-label={`Start a timer for ${text}`}
                className="inline text-green-700 dark:text-green-400 font-medium underline decoration-dotted underline-offset-4 hover:decoration-solid"
              >
                ⏱ {text}
              </button>
            ) : (
              text
            );
          })}
        </p>

        {step.image && (
          <img
            src={step.image}
            alt={`Step ${stepIndex + 1}`}
            className="w-full max-h-56 object-cover rounded-xl mb-4"
          />
        )}
      </div>

      {/* Prev / Next */}
      <div className="flex gap-3 pt-4 border-t mt-4">
        <button
          onClick={onPrev}
          disabled={stepIndex === 0}
          className="flex-1 py-3.5 border border-gray-200 rounded-xl text-gray-600 font-medium disabled:opacity-30 hover:bg-gray-50 active:bg-gray-100 transition-colors text-sm"
        >
          ← Prev
        </button>
        <button
          onClick={onNext}
          className={`flex-2 px-8 py-3.5 rounded-xl font-medium text-sm transition-colors ${
            isLastStep
              ? "bg-green-600 text-white hover:bg-green-700 active:bg-green-800"
              : "bg-green-600 text-white hover:bg-green-700 active:bg-green-800"
          }`}
          style={{ flex: 2 }}
        >
          {isLastStep ? "✓ Finished" : "Next →"}
        </button>
      </div>
    </div>
  );
}
