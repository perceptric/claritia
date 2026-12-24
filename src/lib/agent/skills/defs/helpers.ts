// Helpers: making a skill, and building any workflow from a sentence.

import type { Def } from "./shared.ts";

export const HELPERS: Def[] = [
  {
    slug: "create-a-skill",
    title: "Create a skill",
    group: "helpers",
    speed: "quick",
    result: "Skill",
    ready: false,
    tools: ["use_skill", "propose_skill"],
    description:
      'Turns a job the team repeats into a skill Tia follows: asks what the job is, what a good result looks like and what to avoid, then writes the SKILL.md. Use it when someone says "make a skill", "teach Tia", "save this as a skill" or "every week I ask you to". Do not use it to run a job once.',
    starter: "Create a skill for ",
    body: `A playbook for one job, written so Tia does it the team's way every time.

## When to use
- The person does the same kind of ask again and again.

## When not to use
- A job done once: just do it.

## What you have
- use_skill: read a close Claritia skill as a model.
- propose_skill: saves the skill after the person confirms on a card.

## Steps
1. Ask at most three questions: the job, the result, the must-nots.
2. Read the closest Claritia skill as a model.
3. Write the description with the words people use for the job.
4. Write the body with every section: When to use, When not to use, What you have, Steps, Hard calls, Output.
5. propose_skill, Personal or Workspace.

## Hard calls
- A job that's really two: make two skills.

## Output
The skill's title and description, and the card.`,
    always: ["CONFIRM"],
  },
  {
    slug: "build-a-workflow-from-words",
    title: "Create a workflow",
    group: "helpers",
    speed: "deep",
    result: "Workflow draft",
    ready: false,
    tools: [
      "list_workflows",
      "create_workflow",
      "change_workflow",
      "get_workflow",
      "publish_workflow",
    ],
    description:
      'Builds any workflow from a sentence: "when someone fills the demo form, tag them, wait a day, email them, and alert Sam if they don\'t open". Use it when someone describes steps with "when", "then", "wait" or "if". Do not use it for a welcome series (use Welcome workflow).',
    starter: "Create a workflow that ",
    body: `A draft workflow that does what the sentence says, explained back in words.

## When to use
- Someone describes an automation in a sentence.

## When not to use
- New sign-ups' first emails: use Welcome workflow.

## What you have
- list_workflows, create_workflow, change_workflow, get_workflow, publish_workflow.

## Steps
1. Read the sentence into a trigger, steps, waits and branches.
2. Ask one question for anything missing (which form, which teammate).
3. create_workflow.
4. get_workflow and explain it back in words, so the person can check it.

## Hard calls
- A step Claritia can't do: say so and leave it out.

## Output
The workflow in words and as a link.`,
    always: ["CONFIRM", "DRAFTS"],
  },
];
