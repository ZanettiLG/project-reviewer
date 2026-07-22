---
description: "Use when: creating or modifying implementation plans under .plans/, working with plan README/ROADMAP structure, or coordinating multi-agent execution. Defines the directory layout, naming conventions, status lifecycle, and task template for the plan system."
applyTo: ".plans/**"
---

# Plan System — Structure & Conventions

Each issue must have a persistent plan under `.plans/<issue>/`. This directory is the organized source of context, execution, and coordination between agents.

## Directory Structure

```
.plans/<issue>/
├── README.md
├── ROADMAP.md
├── 001_<step-name>/
│   ├── 001_<task-name>.md
│   ├── 002_<task-name>.md
│   └── 003_<task-name>.md
├── 002_<step-name>/
│   ├── 001_<task-name>.md
│   └── 002_<task-name>.md
└── 003_<step-name>/
    └── 001_<task-name>.md
```

## Conventions

- `<issue>` must be unique, descriptive, and in kebab-case.
- `step_id` and `task_id` must be numeric, orderable, and zero-padded: `001`, `002`, `003`.
- Step directories follow the format `001_step-name`.
- Task files follow the format `001_task-name.md`.
- `README.md` is the stable contract of the plan.
- `ROADMAP.md` is the living, mutable memory of execution.
- Every execution MUST start by reading `README.md` and `ROADMAP.md`.

## README.md

The `README.md` defines the complete issue context and instructs the main agent on how to execute the plan without ambiguity.

Must contain:

- Issue title.
- Context and motivation.
- Main objective.
- In scope.
- Out of scope.
- Functional requirements.
- Technical requirements.
- Acceptance criteria.
- General execution strategy.
- Step order.
- Parallelization rules.
- Coordination rules between agents.
- Validation strategy.
- Known risks.
- Decisions already made.
- Glossary, if needed.

Important rule: `README.md` must NOT be used to record daily progress. It explains the plan. Progress goes in `ROADMAP.md`.

## ROADMAP.md

`ROADMAP.md` is the single source of truth for execution. It must be updated before and after any relevant work.

Must contain:

- Overall issue state: `pending`, `in_progress`, `blocked`, `review`, `done`.
- List of steps with status.
- List of tasks with status.
- Dependencies between tasks.
- Agent responsible for each task in progress.
- Files or areas each task intends to modify.
- Current blockers.
- Decisions made during execution.
- Validation results.
- Summarized update history.

Recommended statuses:

- `pending`: not yet started.
- `claimed`: reserved by an agent, but no changes yet.
- `in_progress`: in execution.
- `blocked`: waiting for decision, dependency, or external fix.
- `review`: completed, awaiting review.
- `done`: finalized and validated.
- `cancelled`: no longer needed.

Important rule: no agent should start a task without first updating `ROADMAP.md`, marking the task as `claimed` or `in_progress`.

## Step Directories

Each `001_step-name/` folder represents a logical stage of the plan.

A step should group tasks that share the same intermediate goal.

Tasks within the same step should be designed for parallel execution whenever possible.

A step must have a clear and verifiable objective.

Examples:

- `001_mapear-estado-atual`
- `002_implementar-base`
- `003_integrar-fluxos`
- `004_validar-e-revisar`

## Task Files

Each `<task_id>_<task-name>.md` file represents a unit of work: small, isolated, and potentially parallelizable.

Each task must be executable by a subagent without depending on implicit context outside of `README.md`, `ROADMAP.md`, and the task file itself.

Recommended template:

```md
# 001 Task Name

## Status

pending

## Objective

Describe exactly what this task must deliver.

## Context

Explain the minimum context needed for a subagent to execute the task.

## Scope

Files, modules, or areas that may be analyzed or modified.

## Out of Scope

What this task must NOT modify.

## Dependencies

- None
- Or list tasks required before this one

## Can Run in Parallel With

- 002_another-task.md
- 003_yet-another-task.md

## Cannot Run in Parallel With

- Tasks that modify the same files
- Tasks that depend on this result

## Execution Instructions

Step-by-step objective for the subagent.

## Acceptance Criteria

Verifiable conditions to consider the task complete.

## Validation

Commands, tests, or inspections required.

## Expected Result

Summary of the expected final artifact or change.

## Execution Notes

Field updated by the subagent during or after execution.
```
