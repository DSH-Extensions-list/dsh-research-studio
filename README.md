# Research Studio

Research Studio adds a research project workbench and a native Research session to DeepSeek Harness. The research service keeps project state, evidence and execution receipts; the workbench and assistant use the same project and native session.

## Workbench controls

Select Research in the native session picker or open Research Studio in the sidebar. Create a project with a question and an authorized working directory, or select an existing project. A new Research session can be bound to the new project. Selecting an existing project opens its native session. Creating a project or asking a question does not start research.

The left rail provides sections and a grouped evidence tree. Select a run to inspect its recorded trajectory, ideas, experiments, manuscript evidence, audits and exports. File references in assistant messages open a source preview alongside the conversation; historical references can specify a content hash. The assistant uses the project's native transcript and shows streamed text and tool activity. Enter sends a message; Shift+Enter inserts a new line. Stop cancels the assistant turn, while Cancel run controls research execution.

Start run presents the configured policy and isolation before starting. Pause waits for a safe checkpoint; cancel requests termination. Failed or interrupted matrix cells require their explicit retry control. An unverified process cleanup blocks further admission. The project working directory can supply imported evidence files. Export creates a versioned manifest; its ZIP download is a separate authenticated action and may be unavailable when the bundle exceeds the server limit.

The workbench reports recorded status and evidence; it does not establish research quality or claim an audit passed without the service's evidence. Browser display and actual provider/runner behavior still depend on the installed host and its configured capabilities.

Import accepts a relative path to an existing text or PDF file under the project's working directory. Research Studio records a copy as evidence; PDF text extraction is reported separately and may be unavailable. The overview shows the latest recorded route and usage where the native provider supplied them, along with bounded counters and elapsed time. Usage may cover only some calls.
