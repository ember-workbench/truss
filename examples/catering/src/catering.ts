// The catering planner in the TypeScript DSL. It has the same rules, in the same order, as
// lib/catering.rb: change both together. README.md has the rules.
import { createModel, sum, type Linear, type Model, type Variable } from '@truss-ts/model'

export interface CateringData {
  budget: number
  restHours: number
  events: Event[]
  staff: Person[]
}

interface Event {
  key: string
  day: number
  start: number
  end: number
  needs: Record<string, number>
}

interface Person {
  key: string
  roles: Record<string, number>
  rate: number
  maxHours: number
  daysOff?: number[]
  wishes: Record<string, number>
}

/** The staff of each event by role. */
export type Plan = Record<string, Record<string, string[]>>

/** One person in one role at one event. Its variable is 1 when the plan has it. */
interface Job {
  event: Event
  person: Person
  role: string
}

const nameOf = ({ event, person, role }: Job) => `${event.key}:${person.key}:${role}`

/** The skill of the person in the role, plus their wish for the event. */
function ratingOf({ event, person, role }: Job): number {
  // `wishes[event.key]` alone also finds the names that each object has, such as `constructor`.
  const wish = Object.hasOwn(person.wishes, event.key) ? person.wishes[event.key] : 0
  return person.roles[role]! + (wish ?? 0)
}

/** Each job that is possible: the event needs the role, and the person has it and works that day. */
const jobsOf = ({ events, staff }: CateringData): Job[] =>
  events.flatMap(event =>
    staff
      .filter(person => !person.daysOff?.includes(event.day))
      .flatMap(person =>
        Object.keys(event.needs)
          .filter(role => Object.hasOwn(person.roles, role))
          .map(role => ({ event, person, role })),
      ),
  )

export function cateringModel(data: CateringData): Model {
  const model = createModel()
  const jobs = jobsOf(data).map(job => ({ ...job, on: model.bool(nameOf(job)) }))
  const busiest = model.int('busiest', 0, data.events.length)

  type PlannedJob = Job & { on: Variable }
  const count = (list: PlannedJob[]) => sum(list.map(({ on }) => on))
  const total = (list: PlannedJob[], value: (job: Job) => number): Linear =>
    sum(list.map(job => job.on.times(value(job))))
  const hours = ({ event }: Job) => event.end - event.start
  const cost = total(jobs, job => hours(job) * job.person.rate)
  const people = data.staff
    .map(person => ({ person, jobs: jobs.filter(job => job.person === person) }))
    .filter(({ jobs }) => jobs.length > 0)
  /** The jobs of a person at each pair of their events for which `test` is true. */
  const pairs = (list: PlannedJob[], test: (a: Event, b: Event) => boolean) => {
    const events = [...new Set(list.map(({ event }) => event))]
    return events.flatMap((a, i) =>
      events
        .slice(i + 1)
        .filter(b => test(a, b))
        .map(b => list.filter(({ event }) => event === a || event === b)),
    )
  }

  model.hard(
    'staff-each-event',
    data.events.flatMap(event =>
      Object.entries(event.needs).map(([role, need]) =>
        count(jobs.filter(job => job.event === event && job.role === role)).equals(need),
      ),
    ),
    { label: 'Each event has the staff that it needs', priority: 100 },
  )
  model.hard(
    'one-job-at-a-time',
    people.flatMap(({ jobs }) => {
      const events = [...new Set(jobs.map(({ event }) => event))]
      const same = events.map(event => jobs.filter(job => job.event === event))
      return [...same, ...pairs(jobs, overlap)]
        .filter(list => list.length > 1)
        .map(list => count(list).atMost(1))
    }),
    { label: 'A person has one job at a time', priority: 100 },
  )
  model.hard(
    'busiest-person',
    people.map(({ jobs }) => busiest.minus(count(jobs)).atLeast(0)),
    { label: 'The busiest person has the most jobs', priority: 100 },
  )
  model.soft(
    'weekly-hours',
    60,
    people.map(({ person, jobs }) => total(jobs, hours).atMost(person.maxHours)),
    { label: 'No person works more than their weekly hours' },
  )
  model.soft(
    'rest',
    40,
    people.flatMap(({ jobs }) =>
      pairs(jobs, (a, b) => shortRest(a, b, data.restHours)).map(list => count(list).atMost(1)),
    ),
    { label: 'Each person rests after a late event' },
  )
  model.soft('budget', 20, [cost.atMost(data.budget)], { label: 'The cost stays in the budget' })

  model.minimize('cost', cost)
  model.minimize('busiest', busiest)
  model.maximize('rating', total(jobs, ratingOf))
  return model
}

/** The plan that the values of a solve give, in the order of the data. */
export function planOf(data: CateringData, values: Record<string, number>): Plan {
  const chosen = jobsOf(data).filter(job => values[nameOf(job)] === 1)
  return Object.fromEntries(
    data.events.map(event => [
      event.key,
      Object.fromEntries(
        Object.keys(event.needs).map(role => [
          role,
          chosen
            .filter(job => job.event === event && job.role === role)
            .map(({ person }) => person.key),
        ]),
      ),
    ]),
  )
}

const overlap = (a: Event, b: Event) => a.day === b.day && a.start < b.end && b.start < a.end

/** Two events on different days with fewer free hours between them than `hours`. */
function shortRest(a: Event, b: Event, hours: number): boolean {
  const [first, second] = a.day <= b.day ? [a, b] : [b, a]
  return (
    first.day !== second.day && (second.day - first.day) * 24 + second.start - first.end < hours
  )
}
