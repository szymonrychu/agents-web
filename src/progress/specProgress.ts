/** Loads what a session is doing on a spec: the spec of its in_progress task(s), else the spec it is the assignee of, the spec's tasks (any agent, plan steps excluded) and its plan steps. */
import { getSpec, listSpecs, listSteps, type Spec, type Step } from '../specs/api'
import { listTasks, type ListQuery, type Task } from '../tasks/api'

export interface SpecProgress {
  spec: Spec
  /** The spec's tasks of every status and agent, without the plan steps (those are in `steps`). */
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

/** Done over total of the plan steps (dropped ones do not count), or of the spec's tasks when the plan has no steps. */
export function doneTotal({ tasks, steps }: Pick<SpecProgress, 'tasks' | 'steps'>): { done: number; total: number } {
  const items: { status: string }[] = steps.length > 0 ? steps : tasks
  const counted = items.filter((i) => i.status !== 'dropped')
  return { done: counted.filter((i) => i.status === 'done').length, total: counted.length }
}

/** Upper bound on pages followed per list, so a runaway cursor cannot loop forever. */
const MAX_PAGES = 20

/** Every task matching the query, following next_cursor up to MAX_PAGES pages. */
async function listAllTasks(query: Omit<ListQuery, 'cursor'>): Promise<Task[]> {
  const items: Task[] = []
  let cursor: string | undefined
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await listTasks({ ...query, cursor })
    items.push(...res.items)
    cursor = res.next_cursor ?? undefined
    if (!cursor) break
  }
  return items
}

/** The key of a live spec the session is the assignee of (a launched spec has no task of the session yet), or null. */
async function assignedSpecKey(sessionId: string): Promise<string | null> {
  const { items } = await listSpecs({ assignee_session: sessionId })
  const live = items.filter((s) => s.status !== 'archived').sort((a, b) => b.updated_at.localeCompare(a.updated_at))
  return live[0]?.key ?? null
}

/** The session's spec progress: the spec of its in_progress task, else the spec it is the assignee of, else null. */
export async function loadSpecProgress(sessionId: string): Promise<SpecProgress | null> {
  const mine = await listAllTasks({ session: sessionId, status: 'active' })
  const key = sessionSpecKey(mine) ?? (await assignedSpecKey(sessionId))
  if (key === null) return null
  // The steps endpoint returns the whole plan in one response (StepList has no cursor), so one call is every step.
  const [spec, tasks, steps] = await Promise.all([getSpec(key), listAllTasks({ spec: key, status: 'all' }), listSteps(key)])
  const stepKeys = new Set(steps.items.map((s) => s.key))
  return { spec, tasks: tasks.filter((t) => t.step === null && !stepKeys.has(t.key)), steps: steps.items }
}
