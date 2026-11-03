---
name: lesson
description: Teach a topic from this project's learning plan (docs/learning/plan.md), using the app's own code, with a short exercise and a saved write-up. Use for /lesson, /lesson R9, "next lesson", "teach me X", "explain X properly", and whenever the user answers "now" to a lesson offered because the work touched a plan topic.
---

# Lesson

The user is learning Electron, React, TypeScript, Vitest and Vite by building this app. They learn
best from their own code, in small steps, with something to do themselves. A lesson that arrives as
one long finished explanation doesn't work for them.

## Pick the topic

Read `docs/learning/plan.md`.

- **A topic was named** (`/lesson R9`, or by name): use it. If it's `done` with no saved lesson, or
  the saved lesson is out of date, teach it again from the current code. If it isn't in the plan,
  say so and offer to add it.
- **No topic was named:** take the first `queued` topic. If there are none, take the first topic in
  the Suggested path that isn't `done`. Say which one and why in a line.
- **A topic in Needs isn't `done`:** tell the user and offer that one first.
- **A topic says "Not in the code yet":** teach it with a small example of where it would fit in this
  app, and be clear that the app doesn't use it.

Read the code in the "In your code" column before teaching, because the paths can go stale. Update
the column if the code has moved.

## Teach it

Work through these in the chat, one concept per message. Wait for the user before moving on.

1. **The idea:** what it is and what problem it solves, in plain words. Define each term the first
   time it appears.
2. **In your code:** walk through a real example, linking to the lines.
3. **The choices:** what the options were, which was picked, and what the others would have cost.
4. **The exercise:** about five minutes or less. Prefer a small real change or a "predict what
   happens" question over a quiz. If it's a real change, keep it to something the user can finish,
   and don't do it for them. Check their answer against the actual behaviour, and run the code or
   the tests when that's possible.

If the lesson was triggered by a task, the exercise can be a piece of that task. Go back to the task
afterwards.

Keep it about the topic. Don't turn it into a lesson on anything under "Not on this plan". If a
listed topic the user hasn't learned comes up, name it and keep going.

## Diagrams

Use one when the shape of the thing is the hard part, such as processes, message flows or when an
effect runs. Most topics don't need one. Draw it with the `diagram-design:diagram-design` skill,
export it with `diagram-design:export-diagram`, and keep the files in `docs/learning/diagrams/`,
named after the topic (`e7-windows`).

## Save it

Once the exercise is checked, or the user skips it, save the lesson so they can reread it without
the chat. Put it in `docs/learning/<id>-<short-name>.md`, for example `r9-use-effect.md`:

```markdown
# R9: useEffect

Taught 2026-11-04. Needs: [R2](plan.md#react).

## The idea

## In your code

## The choices

## Exercise

The task, then the answer or what the user did.

## Remember

Two or three lines worth keeping.
```

Write it as a guide for rereading, not as a transcript of the chat. Link to the code with relative
paths.

Then update the topic's row in the plan: set Status to `done` and link the file in the Lesson column.
If the user stops partway, leave the status as it is, or `queued` if they want to come back to it.

Several sessions share this checkout, so stage only these files if asked to commit.
