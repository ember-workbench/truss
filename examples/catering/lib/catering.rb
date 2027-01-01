# frozen_string_literal: true

# A catering planner: it gives staff to the events of a week. It writes a Truss spec from the data,
# and reads the plan from the values of the solve. examples/catering/README.md has the rules.
module Catering
  module_function

  # One person in one role at one event. Its variable is 1 when the plan has it.
  Job = Struct.new(:event, :person, :role) do
    def name = "#{event["key"]}:#{person["key"]}:#{role}"
    def hours = event["end"] - event["start"]
    def cost = hours * person["rate"]
    def rating = person["roles"][role] + person["wishes"].fetch(event["key"], 0)
  end

  # Each job that is possible: the event needs the role, and the person has it and works that day.
  def jobs(data)
    data["events"].flat_map do |event|
      data["staff"].reject { |person| person.fetch("daysOff", []).include?(event["day"]) }.flat_map do |person|
        event["needs"].keys.select { |role| person["roles"].key?(role) }.map { |role| Job.new(event, person, role) }
      end
    end
  end

  def spec(data)
    all = jobs(data)
    {
      "version" => 1,
      "variables" => all.map { |job| { "name" => job.name, "min" => 0, "max" => 1 } } +
        [{ "name" => "busiest", "min" => 0, "max" => data["events"].size }],
      "groups" => groups(data, all),
      "objectives" => [
        stage("cost", "minimize", all.map { |job| term(job.name, job.cost) }),
        stage("busiest", "minimize", [term("busiest", 1)]),
        stage("rating", "maximize", all.map { |job| term(job.name, job.rating) })
      ]
    }
  end

  # The staff of each event by role, in the order of the data.
  def plan(data, values)
    chosen = jobs(data).select { |job| values[job.name] == 1 }
    data["events"].to_h do |event|
      here = chosen.select { |job| job.event.equal?(event) }
      people = ->(role) { here.select { |job| job.role == role }.map { |job| job.person["key"] } }
      [event["key"], event["needs"].keys.to_h { |role| [role, people.call(role)] }]
    end
  end

  def groups(data, all)
    [
      group("staff-each-event", "Each event has the staff that it needs", 100, true, staffing(data, all)),
      group("one-job-at-a-time", "A person has one job at a time", 100, true, one_at_a_time(data, all)),
      group("busiest-person", "The busiest person has the most jobs", 100, true, busiest(data, all)),
      group("weekly-hours", "No person works more than their weekly hours", 60, false, weekly_hours(data, all)),
      group("rest", "Each person rests after a late event", 40, false, rest(data, all)),
      group("budget", "The cost stays in the budget", 20, false,
            [linear(all.map { |job| term(job.name, job.cost) }, "<=", data["budget"])])
    ]
  end

  def staffing(data, all)
    data["events"].flat_map do |event|
      event["needs"].map do |role, count|
        linear(ones(all.select { |job| job.event.equal?(event) && job.role == role }), "==", count)
      end
    end
  end

  # One role at each event, and no two events at the same time.
  def one_at_a_time(data, all)
    by_person(data, all).flat_map do |jobs|
      same = jobs.group_by(&:event).values
      overlaps = jobs.map(&:event).uniq.combination(2).select { |a, b| overlap?(a, b) }
                     .map { |pair| jobs.select { |job| pair.include?(job.event) } }
      (same + overlaps).select { |list| list.size > 1 }.map { |list| linear(ones(list), "<=", 1) }
    end
  end

  def busiest(data, all)
    by_person(data, all).map { |jobs| linear([term("busiest", 1)] + ones(jobs, -1), ">=", 0) }
  end

  def weekly_hours(data, all)
    by_person(data, all).map do |jobs|
      linear(jobs.map { |job| term(job.name, job.hours) }, "<=", jobs.first.person["maxHours"])
    end
  end

  def rest(data, all)
    by_person(data, all).flat_map do |jobs|
      jobs.map(&:event).uniq.combination(2).select { |a, b| short_rest?(a, b, data["restHours"]) }
          .map { |pair| linear(ones(jobs.select { |job| pair.include?(job.event) }), "<=", 1) }
    end
  end

  def overlap?(one, other)
    one["day"] == other["day"] && one["start"] < other["end"] && other["start"] < one["end"]
  end

  # Two events on different days with fewer free hours between them than `hours`.
  def short_rest?(one, other, hours)
    first, second = [one, other].sort_by { |event| event["day"] }
    first["day"] != second["day"] &&
      ((second["day"] - first["day"]) * 24) + second["start"] - first["end"] < hours
  end

  def by_person(data, all)
    data["staff"].map { |person| all.select { |job| job.person.equal?(person) } }.reject(&:empty?)
  end

  def term(name, coeff) = { "var" => name, "coeff" => coeff }

  def ones(jobs, coeff = 1) = jobs.map { |job| term(job.name, coeff) }

  def linear(terms, operator, rhs) = { "linear" => { "terms" => terms, "op" => operator, "rhs" => rhs } }

  def stage(name, sense, terms) = { "name" => name, "sense" => sense, "terms" => terms }

  def group(key, label, priority, hard, constraints)
    { "key" => key, "label" => label, "priority" => priority, "hard" => hard, "constraints" => constraints }
  end
end
