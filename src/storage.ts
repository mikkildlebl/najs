import type { Settings, Test } from "./types";

const TESTS_KEY = "najs.tests";
const SETTINGS_KEY = "najs.settings";

export function loadTests(): Test[] {
  try {
    const raw = localStorage.getItem(TESTS_KEY);
    const tests = raw ? (JSON.parse(raw) as Test[]) : [];
    return tests.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export function saveTests(tests: Test[]): void {
  localStorage.setItem(TESTS_KEY, JSON.stringify(tests));
}

export function upsertTest(test: Test): void {
  const tests = loadTests().filter((t) => t.id !== test.id);
  tests.push(test);
  saveTests(tests);
}

export function deleteTest(id: string): void {
  saveTests(loadTests().filter((t) => t.id !== id));
}

export function getTest(id: string): Test | undefined {
  return loadTests().find((t) => t.id === id);
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return { apiKey: "", ...(raw ? JSON.parse(raw) : {}) };
  } catch {
    return { apiKey: "" };
  }
}

export function saveSettings(settings: Settings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function newId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
