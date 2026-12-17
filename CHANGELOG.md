# Changelog

Written by `scripts/make_release.sh` from the commit subjects.

## [v0.3.0](https://github.com/pliablepixels/gap-trap/releases/tag/v0.3.0) (2026-12-17)

### Added

- install the latest release instead of main
- a small change takes three agents and no issue
- say when a refine is due
- move repo settings to gap-trap.conf and replace the scripts
- read settings from gap-trap.conf, and stop paying twice
- update the skill, slop-mop, and the repo's gates unasked
- status shows auto mode and whether the skills differ from GitHub
- update slop-mop after gap-trap
- on and off run plain requests as build or review
- build picks its steps, review and update modes, refine reads the ledger
- update.sh replaces an installed copy of the skill from GitHub
- Claude Code workflows for build and review
- run ledger records what each run caught
- docs gate holds P10 to a changed doc or a written reason
- scope script picks the build steps from the diff
- existing arm, zmNinjaNg as it is, against this branch
- five zmNinjaNg trials per cell, with fixed hidden tests
- zmNinjaNg suite, judged by hidden tests and the repo's own gates
- three harder tasks aimed at what gap-trap guards
- measure agents with and without gap-trap
- build mode takes a stated intent to a merged PR
- agent loop and new gate jobs in the reference CI
- mutation smoke reference for any stack
- flake check runs each changed test five times at head
- acceptance trace ties each acceptance line to a test
- dependency gate holds C1 to a written reason
- tamper gate fails changes that weaken the gates
- stop gate blocks an agent's stop while its gates are red

### Fixed

- say whether an update waits and what the repo lacks
- report the CI jobs to make required
- C3, C6, and P5 name a gate that exists
- proven red reads each commit's own type on a push
- lint in pre-commit through the ratchet
- check file length room before implementing
- keep one slop-mop copy in ~/.agents/skills
- ask before installing or updating slop-mop
- work on a gt/ branch with hooks on, and fail loudly on prepare
- define gates:fast, default flake to vitest, require the review
- tamper gate watches configs, weak assertions, and the approver
- agent loop hands every unfinished path to a person
- one test-file pattern across proven red, flake, and trace
- stop gate covers new branches and subagents
- keep the runner's own Claude Code config out of both arms
- cap each agent run with EVAL_TIMEOUT_S

### Documentation

- describe the hash and PR body checks as the scripts run them
- record the first results
- use the gap-trap logo in the explainer deck
- link the explainer deck to the GitHub repo
- replace the landing page with the explainer deck
- add explainer slide deck for gap-trap

### Internal

- do not read the CI variable GitHub sets
- add make_release.sh, replacing release.sh
- skip a rerun on an unchanged tree, verify with the same script
- ignore run logs

## [v0.2.2](https://github.com/pliablepixels/gap-trap/releases/tag/v0.2.2) (2026-09-29)

### Fixed

- #2 proven red judges each new test, and runs without --title

## [v0.2.1](https://github.com/pliablepixels/gap-trap/releases/tag/v0.2.1) (2026-09-23)

### Documentation

- fix documentation (grammar-moderate-001)

## [v0.2.0](https://github.com/pliablepixels/gap-trap/releases/tag/v0.2.0) (2026-09-17)

### Fixed

- close the defects the audit found in every port

### Documentation

- match the spec to the gates

### Internal

- run the gate tests on every push

### Other

- Fix typo in validation importance section
- reminder to review the rules

## [v0.1.0](https://github.com/pliablepixels/gap-trap/releases/tag/v0.1.0) (2026-09-16)

### Added

- make the framework work in Claude Code and Codex
- language-neutral gates and stack tables
- gap-trap, a setup skill for an agent quality framework

### Fixed

- close five gaps the Claude Code and Codex trial exposed
- findings from the setup run on a Go repo
- findings from the first setup run on a TypeScript repo

### Documentation

- say how each harness loads the instruction files
- cover Codex in the README and the site
- show the GitHub star count in the site header
- add a GitHub Pages site that explains gap-trap
- move the logo to assets/ and put the model note back under Install
- add the gap-trap logo to the README
- explain how to update the skill
- offer a repo check against the framework after setup
- drop the origin repo's commit counts from the README
- migrate existing instruction files during setup
- make the problem statement apply to any codebase
- add the skills CLI install command
- restructure the README into short sections
- rewrite the README opening in plain language
- cite the chapter's own commit numbers
- link the rendered chapter 14 as the inspiration
- open the README with the plain-language tagline

### Internal

- add a release script that tags and writes the notes
- drop a stray .pyc committed by mistake

### Other

- Fix formatting issue in README.md
- nits
