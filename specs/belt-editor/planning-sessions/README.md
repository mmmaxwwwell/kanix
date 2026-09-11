# Pinned planning sessions

This directory contains Claude Code session JSONLs that authored the
feature's planning artifacts (`spec.md`, `plan.md`, `data-model.md`,
`research.md`, `workflows.md`). They are pinned here — instead of being
read live from `~/.claude/projects/<repo-slug>/` — so that the meta-planner
brief at [specs/META.md](../../META.md) can be regenerated reproducibly on
any machine and is auditable in git.

## Selection criteria

A session is pinned here only if it wrote one of the planning artifacts
above. Execution/remediation sessions that only touched `tasks.md` after
the fact are not pinned — they're noise for the brief.

## When to add a session

If a new planning session creates or substantially rewrites a planning
artifact, copy its JSONL from `~/.claude/projects/-<repo-slug>/<uuid>.jsonl`
into this directory.

To find the right UUID for a recent session, see the runner's
`--regen-brief` log output, or grep `~/.claude/projects/-home-max-git-kanix/`
for sessions that called `Write` against `specs/belt-editor/*.md`.

## When to remove a session

Sessions can be removed if their content is fully superseded by a later
pinned session (the later session covers the same ground in more detail).
The brief's `sources:` frontmatter is the authoritative record of what
was used the last time the brief was regenerated.
