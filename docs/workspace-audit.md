# Browser Workspace audit (BR-001 to BR-021)

| ID | Item | Status | Evidence / gap |
|---|---|---|---|
| BR-001 | Embedded browser | Decided: reader | User chose to keep the reader model (server egress, text rendering). Not an Android WebView. |
| BR-002 | Back, forward, reload, stop | Done | goStep, reloadTab, stopLoading in controller.ts |
| BR-003 | Address/search bar | Done | navigateInput; search uses sample hosts |
| BR-004 | Tabs | Done | openTab, closeTab, selectTab; MAX_TABS = 4 |
| BR-005 | History | Done | visits, HistoryDialog, clearHistory |
| BR-006 | Bookmarks | Done | toggleBookmark, removeBookmark, Bookmarks dialog, toolbar menu item. Tested. |
| BR-007 | Downloads | Partial | Re-audit: "Download page as text" saves the current page's text and lists it in Downloads, and the Downloads dialog exists. Real file downloads to a managed folder (spec §4.1) are not implemented. |
| BR-008 | Homepage | Done | astra://home, editable markdown |
| BR-009 | Homepage editor | Done | Sections (## headings) can be added, deleted, reordered and restored from shipped defaults. Text editing and reset kept. Tested: src/browser/homepageSections.test.ts, e2e. Existing saved homepages keep their old content until reset. |
| BR-010 | Browser settings | Partial | Re-audit: agent access is enforced in the controller (startAgentTask and the agent loop check agentAccess). Search settings not re-checked. |
| BR-011 | Session persistence | Done | localStorage with reload recovery |
| BR-012 | Browser registration | Partial | Re-audit: Android registration (spec §4.5) needs a native shell, which the web app does not have. Not verified against an agent run. Needs a decision on whether it is in scope. |
| BR-013 | web/index.html homepage | Deviates | Homepage is markdown in app state, not web/index.html |
| BR-014 | browser.jpg background | Done | Re-audit: public/browser.jpg (78 KB) is in the workspace and used as the browser canvas background (BrowserView). |
| BR-015 | Six quick links | Done (samples) | Six sample-site links on the default homepage. Existing saved homepages keep their old content until reset. |
| BR-016 | Sidebar | Partial | Browser group in the app sidebar: Homepage, Bookmarks, History, Downloads. Workflows entry present but disabled until Workflow Studio (BR-018). |
| BR-017 | Telemetry | Done | Live indicators in the sidebar: agent tasks active, tabs loading, recording, online/offline. Each reads app state; nothing estimated. |
| BR-018 | Workflow shortcuts | Blocked | Needs Workflow Studio |
| BR-019 | Homepage persistence | Done | Saved in browser state |
| BR-020 | Floating controls | Partial | Toolbar menu exists. Right-side cluster not verified |
| BR-021 | Responsive layout | Partial | Drawer and mobile layout exist. Tablet not verified |

## Re-audit notes

Re-audited against code on the current branch. Items not re-checked in this pass keep their earlier status: BR-020 (floating controls, right-side cluster) and BR-021 (tablet layout). Those still need a browser check.
