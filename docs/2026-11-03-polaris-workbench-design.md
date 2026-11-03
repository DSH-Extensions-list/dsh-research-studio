# Polaris-style Research Studio refinement

The user delegated design decisions and implementation on 3 November 2026, with an explicit requirement for PolarisGo's appearance and DeepSeek Harness's theme. This supersedes the earlier proposal to introduce an independent graphite/periwinkle palette.

Use the public PolarisGo demonstration captures in ../../../../work/polaris-chat-reference.jpg and polaris-chat-later.jpg as the spatial reference: compact evidence tree, continuous report with expandable stage records and tables, and a persistent opposite-side assistant. Keep the DSH host's existing activity bar. Match the demonstrated structure and density; do not import Polaris branding, invented scientific results, fake controls or private-product parity claims.

## Direction and choices

Product: a workspace for supervising bounded research and asking evidence-grounded questions.
Character: calm, exact, inspectable.
World: documents, experiment records and source receipts in a research workbench.
Moments: real manuscript/figure previews and evidence-backed answers carry the visual interest.
Signature: a citation keeps its exact path/hash/run context visible beside the conversation.

The alternative reading-room direction would improve long manuscript reading but conflicts with the requested host continuity. The investigation ledger is useful inside audit/experiment sections, but making it the entire product would weaken conversation and reading. The selected workbench combines the demonstrated Polaris spatial organization with DSH theme tokens.

Consume native --dsw-alias-* colors and --dsh-font-family-* typography, with standalone fallbacks. Use host background, sidebar, raised surface, borders, primary/secondary labels, links and contrast-button tokens. No separate teal theme. Use compact 13px navigation, 14px reading text, 20px page titles and 16–18px questions. Use consistent 4px spacing steps, quiet surface boundaries and restrained selection. Keep full source paths and run/version identity available without wrapping every rail row across many lines.

## Scope

Refine client.js and its meaningful DOM interaction coverage. Improve all existing sections; replace prominent generic JSON with readable field/record presentation and preserve raw records in advanced disclosures. Preserve exact values and unknown/partial provenance. Keep actual run controls, start-policy review, import, histories, explicit retries, clean-up gates, native chat streaming/stop, contextual source links and independent previews. Do not change backend behavior, model routing, Conductor or research policy.

The assistant remains adjustable on desktop, with settings out of its title line, continuous prose and small user bubbles. On narrow screens report, chat and evidence remain explicitly reachable. Respect reduced motion; transitions explain hover/focus/disclosure states with no looping decoration. Native disclosure semantics are preferable to incomplete ARIA tree roles.

## Acceptance

Existing native-factory tests remain valid; extend tests for readable records, file identity and narrow-screen evidence routing. Run full package checks. Install only into the already isolated local qualification DSH host after verifying it is idle. Verify actual served client bytes and preserved project IDs. Inspect the real app at desktop and narrow widths, including citation preview alongside chat, settings, disclosure navigation and layout overflow. Do not modify the user's separate active desktop Conductor worker. Record any unverified behavior honestly.

References and current-state audit: /mnt/kingston/Improving Deepseek/outputs/ui-redesign-research/terra-research.md and current-ui-audit.md. Unslop process guidance by Damir Sokolovsky, CC BY 4.0; source skill retains its attribution at /home/sushi/.codex/skills/unslop/SKILL.md.
