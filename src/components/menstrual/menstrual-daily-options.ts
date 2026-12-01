import type { DailyFlow, DailySymptom } from "@/domain/menstrual/menstrual-client";

export const flowLabels: Readonly<Record<DailyFlow, string>> = { spotting: "点滴", light: "少量", medium: "中等", heavy: "大量" };
export const symptomLabels: Readonly<Record<DailySymptom, string>> = {
  cramps: "腹痛 / 痛经",
  lower_back_pain: "腰酸",
  diarrhea: "腹泻",
  breast_tenderness: "乳房胀痛",
  low_appetite: "食欲不振",
  headache: "头痛",
  fatigue: "疲劳",
  mood_changes: "情绪变化",
  other: "其他",
};

export const dailyFlows = Object.keys(flowLabels) as DailyFlow[];
export const dailySymptoms = Object.keys(symptomLabels) as DailySymptom[];
