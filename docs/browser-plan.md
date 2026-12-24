# Browser product: build plan (sequential)

Order confirmed by the user: build one pillar after another.

1. Browser Workspace: BR-001 to BR-021 (WebView, navigation, tabs, history, bookmarks, downloads, homepage, settings, session persistence, sidebar, quick links, responsive layout).
2. Browser Agent Runtime: BR-022 to BR-032 (engine abstraction, inspection, semantic targeting, actions, waits, verification, sessions, evidence). Includes evaluating at least two open-source browser-control engines before choosing the adapter.
3. Workflow Studio: BR-044 to BR-072 (recorder, visual editor, IR/DSL, validation, versioning, undo/redo, library).
4. Browser Governance: BR-033 to BR-043 (capability manifests, domain allow/deny lists, action permissions, approvals, revocation, isolation, limits, audit).
5. Browser Operations: BR-073 to BR-087 (scheduler, queue, multi-agent execution, replay, drift detection, checkpoints, takeover, evidence, history).

Status
- Pillar 1: not started. The existing reader (BrowserView, server/egress.ts) is a starting point and needs an audit against BR-001 to BR-021.
- Login and PWA: done (see src/auth, public/manifest.webmanifest, public/sw.js).
- Production deploy: blocked on Vercel deployment protection (see the astra-workspace project).
