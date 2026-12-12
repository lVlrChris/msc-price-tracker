# ms-price-tracker

This is a learning project. The user chooses what they want to learn, and the list lives in
[docs/learning/plan.md](docs/learning/plan.md).

## Before building

Check whether the work touches a topic in the plan. "Touches" means the work uses or changes that
concept in a way worth understanding, not that a line of it happens to be nearby.

- **`not started` or `queued`:** ask in one line, "This touches R9 (useEffect): lesson now, or
  later?" Now: run the `lesson` skill before writing that code. Later: set the topic to `queued`
  and carry on. Ask once per topic per task. If a topic in **Needs** isn't `done`, say so and offer
  that one first.
- **`done`:** build it, and add a one-line reminder with a link to the lesson if there is one.
- **Not listed:** just build it. No lesson and no exercise.

## Always, on all work

- Explain design and architecture choices: the options, which one was picked, why, and what the
  others would have cost. Keep it short.
- Define a term or acronym the first time it comes up.
- Keep [docs/data-model.html](docs/data-model.html) in step with `electron/db/schema.ts`: when a
  change adds, removes or renames a table, column or foreign key, update the diagram in the same
  commit, in its existing style (the date in its header too).
