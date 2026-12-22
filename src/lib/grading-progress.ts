export const gradingStages = {
  preparing: "Se pregătesc fotografiile",
  grading: "Se corectează lucrarea",
  done: "Rezultatul este gata",
} as const;

export type GradingStage = keyof typeof gradingStages;

// The numeric API is only called while a grading session is running.
// This is the position of the current step, never a provider time estimate.
function activeStage(stage: GradingStage | number): GradingStage {
  return typeof stage === "number" ? "grading" : stage;
}

export function gradingProgress(elapsedMs: number, imageCount?: number): number;
export function gradingProgress(stage: GradingStage): number;
export function gradingProgress(stage: GradingStage | number): number {
  return { preparing: 0, grading: 50, done: 100 }[activeStage(stage)];
}

export function gradingStageMessage(stage: GradingStage | number): string {
  return gradingStages[activeStage(stage)];
}
