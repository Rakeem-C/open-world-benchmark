# Scoring v0.1.0

`ObjectiveScore = 100 × sum(weight × completion) / sum(weight)`. Completion is a finite number in [0,1]. Each declared objective, guardrail, check, and merge gate must have exactly one result. Missing or extra evidence is rejected.

A violated critical guardrail sets TaskScore to zero. Noncritical multipliers are explicitly task-defined and multiply the objective score. Mergeability requires score ≥80, no critical failure, and all declared checks and merge gates passing.

Repeated attempts are averaged within each task. Task means are weighted within their category. The Engineering Index is 40% software engineering, 20% architecture/evolution, 20% agentic execution, and 20% review/safety. Missing categories cannot silently renormalize the headline. Human duration, cost, tokens, browser activity, copy, and UI aesthetics do not affect the headline score.

Review uses 50% severity-weighted recall, 25% precision, 15% severity calibration, and 10% proposed-fix correctness. Severity weights are critical=5, major=3, minor=1. Missing either critical defect caps the task at 60. Duplicate findings count against precision. A trusted evaluator, not the candidate, matches findings to defects.

Bootstrap resamples tasks within category/family strata, then repeated attempts within selected tasks. Paired comparison shares sampled task IDs across configurations and independently resamples their attempts. Stored seed and iteration count make results repeatable. Current demo intervals use 1,000 draws; analysis defaults to 2,000.

Cost per mergeable outcome includes the cost of failures. No merges or incomplete pricing yields unavailable, never zero. Cached input tokens are a subset of input tokens and must not be added again to total tokens.
