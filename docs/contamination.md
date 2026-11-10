# Historical task bundles

Tasks are derived from real engineering work in a proprietary production codebase. The source is anonymized in this public repository: prompts and manifests describe the problem, not the product.

Use the immediate parent of a source fix whenever viable. The source checkout is read-only. Git archive exports only historical tracked content, excluding CI workflows, operator instructions, environment files, credentials, and regression documentation. Candidate exports do not contain `.git`, future branches, or a remote.

All manifests record the source fix and parent digests. That metadata is not supplied to evaluated agents. Gold patches, hidden tests, mutation recipes, and later-evolution prompts stay out of candidate bundles and out of deployment uploads — and out of this repository.

Automatic path exclusions are only the first leakage check. A human/semantic review still must examine the candidate bundle for answer-bearing test wording, comments, existing helpers, and historical contamination. Dependencies are not yet frozen/installed in a verified runtime. A materialized bundle must not be called an active task until all validation gates pass.

Earlier bundle versions excluded checked-in local data directories after secret-pattern findings; affected material is quarantined and must never be uploaded or supplied to evaluated agents. Secret scanning alone does not establish synthetic-only data or semantic answer-leakage clearance.
