---
name: iterative-refinement
description: "Use only when the user explicitly requests iterative-refinement by name (for example, /iterative-refinement or $iterative-refinement). Improve something toward a user-defined objective through repeated rounds of independent subagents: an evaluator scores every item and aspect from 0 to 10, a fixer corrects the reported problems, and the loop repeats until every score exceeds the target (default: greater than 9). Subagents run with the same model and reasoning effort as the caller."
---

# Iterative Refinement

Coordinate rounds of independent evaluation and correction until an evaluator scores every item in scope above the target in every aspect. The user supplies the objective and, optionally, the target; everything else follows this workflow. Deliver progress and results in the user's language and preserve the project's code conventions.

## Define the goal

Extract from the request or skill arguments:

| Parameter | Default |
| --- | --- |
| **Objective** | Required: what to improve and the scope, for example "the design and layout of the whole site, including every screen and game" or "the clarity of the API documentation". |
| **Target** | Every aspect of every item scores strictly greater than 9 on a 0–10 scale. Honor any other threshold, comparison ("at least 8", "above 9.5") or aggregation the user states. |

If the objective is missing or too vague to evaluate, ask one concise question and wait. For PT-BR: "Qual é o objetivo da melhoria e o que deve ser avaliado?" Do not ask about parameters that have defaults.

Read applicable `AGENTS.md` instructions, project documentation, and manifests. Learn how to build, run, test, and inspect the project for this objective, for example by starting the app and capturing screenshots for visual work, or by running benchmarks for performance work. Record the Git state and preserve existing user changes.

Build the **inventory**: enumerate every item in scope, such as screens, routes, games, components, endpoints, or documents. Cover the whole scope instead of sampling it, and disclose any exclusion with its reason.

Build the **rubric**: the aspects to score, each with a short definition and anchors describing what earns roughly 5, 7, 9 and 10. Aspects named by the user take precedence; otherwise choose those that matter for the objective (for visual design, for example: hierarchy, consistency, typography, spacing and alignment, color and contrast, responsiveness, interaction states, and accessibility). Freeze the rubric after the first evaluation so scores stay comparable across rounds. Never relax a criterion or an anchor to reach the target; any change must be disclosed with its reason.

Send the user a brief summary of the objective, target, inventory size, and rubric, then start without waiting for approval unless something remains ambiguous.

## Match the caller's model and effort

Every evaluator and fixer runs with the same model and reasoning effort as the session that invoked this skill. Never substitute a smaller or cheaper model or a lower effort to save cost.

Identify the current model and effort from the session context. When the delegation tool accepts them (for example, `model` and `effort` on Claude Code's Agent tool, or the model and reasoning-effort settings of a Codex agent), pass them explicitly: this skill is the explicit instruction to set them. Rely on default inheritance only when the tool guarantees that both are inherited. If the exact effort cannot be determined or set, say so in the first progress update instead of assuming silently.

Use fresh agents, not forks that inherit the coordinator's conversation: an evaluator that knows what was fixed is no longer independent. If subagents are unavailable, explain that the workflow depends on independent evaluation and ask how to proceed.

## Run the rounds

Each round has four steps.

1. **Evaluate.** Dispatch a new evaluator every round. Give it the objective, the inventory, the frozen rubric with anchors, the target, and instructions for running and inspecting the project. Do not give it previous scores, fixer reports, or the coordinator's expectations. The evaluator only reviews: it does not edit project files. It must inspect real behavior whenever the objective concerns observable output, such as rendering every screen at the relevant viewports and states, instead of judging from source alone. It returns:
   - a matrix of every item against every aspect, scored from 0 to 10 (decimals allowed);
   - for each score that does not meet the target, concrete evidence: location, observed problem, why it costs points, and what would raise it above the target;
   - the items or states it could not inspect. An uninspected cell counts as unevaluated, never as passing.
2. **Check.** Verify that the matrix covers the whole inventory and rubric and that low scores carry evidence. Re-dispatch evaluation for missing cells. If every cell meets the target, go to **Finish**.
3. **Fix.** Dispatch fixers with the failing cells and their evidence. Fixers may edit the project within the objective's scope. Run several fixers in parallel only with disjoint file ownership, and serialize changes to shared foundations such as design tokens, global styles, or shared components. Instruct each fixer to:
   - fix root causes, preferring system-level changes over per-item patches when the same problem repeats;
   - preserve functionality, content, and project conventions;
   - never game the score: do not remove or hide features, shrink the scope, edit the rubric, or tailor changes to an evaluator instead of the objective;
   - run the relevant checks (typecheck, lint, tests, build) and inspect the result the same way the evaluator does;
   - return the changed files, how each finding was addressed, check results, and anything left unresolved.
4. **Integrate.** Review the combined diff, run the project checks, and fix or return any breakage before the next round. Record the round in a scoreboard: minimum score, average, failing cells, and the main changes.

After each round, give the user a one-line progress update, such as "Rodada 3: nota mínima 8,4; 5 de 72 itens abaixo da meta".

When a score drops between rounds, check whether a fix caused it and give its recovery priority in the next fix step. Scores from different evaluators vary; judge progress by the trend across rounds, not by a single cell.

## Stop

Stop when any of these happens:

- **Success:** one complete evaluation in which every cell meets the target.
- **Stagnation:** two consecutive rounds raise neither the minimum score nor the number of passing cells. Change the approach once (for example, a foundation-level redesign instead of local adjustments); if the next round still stagnates, stop.
- **Blocker:** progress needs a user decision, access, or a working environment that is missing.

For any stop other than success, report the current state and ask whether to continue, change the approach, or adjust the target. Do not loop indefinitely.

## Finish

Deliver one final report:

- the objective, target, rubric, and number of rounds;
- the final score matrix, or a summary with the lowest cells when it is large;
- the evolution of the minimum and average scores per round;
- the main changes, the checks that actually ran, and their results;
- remaining limitations, unevaluated items, and assumptions about model or effort.

Scores reflect the evaluator's judgment against the rubric, not objective proof; say so when it matters. Do not commit, push, or deploy unless the user asks.
