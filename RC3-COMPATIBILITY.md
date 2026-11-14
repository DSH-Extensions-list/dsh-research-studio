# Harness RC3 compatibility

Version 0.3.4 targets DeepSeek Harness 0.2.2-rc.3. It preserves the installed native Research workbench and its existing local Git history.

The native execution adapter passes parent, prompt and activation options directly to subagents.startActivation. The work-ownership guard uses waitForTreeWork in place of the removed waitForChildren method. SDK peers target exact RC3 packages, Cordis 4.1.0 and Schemastery 3.19.0.

Run `pnpm install --frozen-lockfile` and `pnpm run check` to build the client, check syntax and run the complete test suite. Existing qualification details and known limits are in VERIFICATION.md and docs/alpha3-qualification.md. The root/lead Research flow was tested; child-owned whole-tree admission is not independently verified.

The tested tarball retains package name dsh-research-studio. This repository publication does not publish a new npm version.
