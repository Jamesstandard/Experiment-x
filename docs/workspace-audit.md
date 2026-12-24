# Browser Workspace audit (BR-001 to BR-021)

| ID | Item | Status | Evidence / gap |
|---|---|---|---|
| BR-001 | Embedded browser | Partial | Reader-based. Fetches via server egress and renders text. Not an Android WebView; this is a web PWA. Needs a decision. |
| BR-002 | Back, forward, reload, stop | Done | goStep, reloadTab, stopLoading in controller.ts |
| BR-003 | Address/search bar | Done | navigateInput; search uses sample hosts |
| BR-004 | Tabs | Done | openTab, closeTab, selectTab; MAX_TABS = 4 |
| BR-005 | History | Done | visits, HistoryDialog, clearHistory |
| BR-006 | Bookmarks | Missing | Settings dialog says "not available in this prototype" |
| BR-007 | Downloads | Missing | Not available in this prototype |
| BR-008 | Homepage | Done | astra://home, editable markdown |
| BR-009 | Homepage editor | Partial | Edit and reset only. No add, delete, reorder or restore of sections |
| BR-010 | Browser settings | Partial | Agent access and search settings. Need to confirm each affects runtime |
| BR-011 | Session persistence | Done | localStorage with reload recovery |
| BR-012 | Browser registration | Partial | Not verified against the agent run |
| BR-013 | web/index.html homepage | Deviates | Homepage is markdown in app state, not web/index.html |
| BR-014 | browser.jpg background | Missing | No image in workspace or uploads |
| BR-015 | Six quick links | Missing | Only four sample hosts. The six sites were not provided |
| BR-016 | Sidebar | Partial | History only. Bookmarks, workflows and shortcuts missing |
| BR-017 | Telemetry | Missing | No live activity indicators |
| BR-018 | Workflow shortcuts | Blocked | Needs Workflow Studio |
| BR-019 | Homepage persistence | Done | Saved in browser state |
| BR-020 | Floating controls | Partial | Toolbar menu exists. Right-side cluster not verified |
| BR-021 | Responsive layout | Partial | Drawer and mobile layout exist. Tablet not verified |
