# Browser Workspace audit (BR-001 to BR-021)

| ID | Item | Status | Evidence / gap |
|---|---|---|---|
| BR-001 | Embedded browser | Decided: reader | User chose to keep the reader model (server egress, text rendering). Not an Android WebView. |
| BR-002 | Back, forward, reload, stop | Done | goStep, reloadTab, stopLoading in controller.ts |
| BR-003 | Address/search bar | Done | navigateInput; search uses sample hosts |
| BR-004 | Tabs | Done | openTab, closeTab, selectTab; MAX_TABS = 4 |
| BR-005 | History | Done | visits, HistoryDialog, clearHistory |
| BR-006 | Bookmarks | Done | toggleBookmark, removeBookmark, Bookmarks dialog, toolbar menu item. Tested. |
| BR-007 | Downloads | Missing | Not available in this prototype |
| BR-008 | Homepage | Done | astra://home, editable markdown |
| BR-009 | Homepage editor | Done | Sections (## headings) can be added, deleted, reordered and restored from shipped defaults. Text editing and reset kept. Tested: src/browser/homepageSections.test.ts, e2e. Existing saved homepages keep their old content until reset. |
| BR-010 | Browser settings | Partial | Agent access and search settings. Need to confirm each affects runtime |
| BR-011 | Session persistence | Done | localStorage with reload recovery |
| BR-012 | Browser registration | Partial | Not verified against the agent run |
| BR-013 | web/index.html homepage | Deviates | Homepage is markdown in app state, not web/index.html |
| BR-014 | browser.jpg background | Missing | No image in workspace or uploads. Needs the file. |
| BR-015 | Six quick links | Done (samples) | Six sample-site links on the default homepage. Existing saved homepages keep their old content until reset. |
| BR-016 | Sidebar | Partial | Browser group in the app sidebar: Homepage, Bookmarks, History, Downloads. Workflows entry present but disabled until Workflow Studio (BR-018). |
| BR-017 | Telemetry | Done | Live indicators in the sidebar: agent tasks active, tabs loading, recording, online/offline. Each reads app state; nothing estimated. |
| BR-018 | Workflow shortcuts | Blocked | Needs Workflow Studio |
| BR-019 | Homepage persistence | Done | Saved in browser state |
| BR-020 | Floating controls | Partial | Toolbar menu exists. Right-side cluster not verified |
| BR-021 | Responsive layout | Partial | Drawer and mobile layout exist. Tablet not verified |
