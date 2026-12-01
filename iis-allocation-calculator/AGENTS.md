# IIS calculator publication

The user requires every future calculator update to be published in the same task
to BOTH destinations:

- https://grarse.github.io/team-projects/iis-allocation-calculator/
- https://workspace.api43.ru/project/iis-allocation-calculator/

Implement locally, run model.test.cjs and check desktop/mobile behavior, commit
reviewed changes on main, then run `./scripts/publish-iis.ps1` from the repository
root. This invokes the owner-operated deployment tooling in
C:/Users/kocmo/Documents/ChatGPT/cheap_API. Read that project's AGENTS.md and
deploy/workspace-sites/README.md before changing the host or deployment tooling.
The wrapper handles the GitHub push as well as API43 publication. It needs clean
committed checkouts. Never finish after publishing only one destination.

The public runtime consists of index.html, style.css, model.js and app.js only.
Deployment packages these exact Git blobs and verifies each file on both hosts.
Keep private SSH/backup credentials outside this repository. Do not edit directly
on the server, overwrite other projects, restart unrelated applications, force
push, or claim publication/backup succeeded without verified receipts.
