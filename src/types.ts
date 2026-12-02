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

/** One accepted answer in the game; rarer/deeper answers get a higher tier. */
export interface GameAnswer {
  answer: string;
  variants: string[];
  /** 1 = the obvious answer everyone thinks of … 5 = correct but rare, shows real knowledge. */
  tier: number;
  note: string;
}

/** An open prompt with many correct answers, e.g. "Nämn en orsak till …". */
export interface GamePrompt {
  prompt: string;
  answers: GameAnswer[];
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
  /** Open prompts for the game. Missing on tests made without Claude. */
  prompts?: GamePrompt[];
  /** Best game score. */
  best?: number;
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
