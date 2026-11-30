/** Loads what a session is doing on a spec: the spec of its in_progress task(s), the session's tasks on it and the spec's plan steps. */
import { getSpec, listSteps, type Spec, type Step } from '../specs/api'
import { listTasks, type Task } from '../tasks/api'

export interface SpecProgress {
  spec: Spec
  /** The session's open tasks on the spec. */
  tasks: Task[]
  steps: Step[]
}

/** The spec of the session's most recently updated in_progress task that has one, or null. */
export function sessionSpecKey(tasks: Task[]): string | null {
  const working = tasks.filter((t) => t.status === 'in_progress' && t.spec !== null)
  working.sort((a, b) => b.updated_at.localeCompare(a.updated_at))
  return working[0]?.spec ?? null
}

/** The first in_progress step, else the first ready open one. Never asks the server (steps/next mutates). */
export function currentStep(steps: Step[]): Step | undefined {
  return steps.find((s) => s.status === 'in_progress') ?? steps.find((s) => s.status === 'open' && s.ready)
}

/** Done over total of the plan steps (dropped ones do not count), or of the session's tasks when the spec has no steps. */
export function doneTotal({ tasks, steps }: Pick<SpecProgress, 'tasks' | 'steps'>): { done: number; total: number } {
  const items: { status: string }[] = steps.length > 0 ? steps : tasks
  const counted = items.filter((i) => i.status !== 'dropped')
  return { done: counted.filter((i) => i.status === 'done').length, total: counted.length }
}

/** The session's spec progress, or null when no in_progress task of the session is on a spec. */
export async function loadSpecProgress(sessionId: string): Promise<SpecProgress | null> {
  const page = await listTasks({ session: sessionId, status: 'active' })
  const key = sessionSpecKey(page.items)
  if (key === null) return null
  const [spec, steps] = await Promise.all([getSpec(key), listSteps(key)])
  return { spec, tasks: page.items.filter((t) => t.spec === key), steps: steps.items }
}
