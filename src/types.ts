export type QuestionKind = "mc" | "tf" | "short";

export interface Question {
  kind: QuestionKind;
  prompt: string;
  /** Multiple choice: the options. Empty for other kinds. */
  options: string[];
  /** Multiple choice: index of the correct option. */
  correctIndex: number;
  /** True/false: the correct answer. */
  correctBool: boolean;
  /** Short answer: accepted answers (any of them counts). */
  accepted: string[];
  /** Shown after answering. */
  explanation: string;
}

export interface Test {
  id: string;
  title: string;
  material: string;
  questions: Question[];
  createdAt: number;
  source: "ai" | "local";
  /** Share of questions right on the first try, last round (0–1). */
  lastScore?: number;
}

export type KindFilter = "mixed" | QuestionKind;

/** Who writes the questions: Claude via API key, Claude via copy-paste, or najs itself. */
export type Method = "api" | "manual" | "local";

export interface Settings {
  apiKey: string;
  method?: Method;
}

export interface Draft {
  title: string;
  material: string;
  count: number;
  kinds: KindFilter;
}
