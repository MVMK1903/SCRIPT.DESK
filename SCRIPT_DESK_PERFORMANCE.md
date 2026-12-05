# ScriptDesk responsiveness standard

Applies to every new feature and correction, all tools, and both desktop platforms.

- Keep the approved design, animations and outgoing screen or an opaque matching cover visible until the destination is ready. Never flash the underlying workspace.
- Aim for visible click feedback within 100 ms, warm navigation within 200 ms, and authorized local data within 500 ms under normal test conditions. These are targets, not guarantees. Report measured p50/p95 and cold/warm conditions.
- Batch independent database reads; request only required fields; avoid duplicate network calls and unnecessary full-screen renders. Decode images asynchronously. Move nonessential work out of the navigation critical path.
- Show a useful immediate screen and explicit loading/error feedback while necessary authentication or network requests complete. Cancel obsolete read requests and discard stale responses, including on account change. Never automatically retry an uncertain mutation.
- Never cache protected screenplay data, membership grants, OTP results or authorization decisions to bypass fresh security checks. Preserve role isolation, session checks, permission enforcement, encryption and safe conflict handling.
- Review network waterfalls and long tasks in Chrome DevTools on representative projects. Test repeated navigation, account switching, revoked access, slow/offline network and concurrent saves; verify no data loss.
- Before approving a feature, run existing regression tests plus tests for the changed path. Record the actual device, dataset, sample count and latency. Do not claim measured improvement without live measurements.
- Local preview API timings: call `sdPerfReport()` in DevTools Console. The report contains only the last 100 operation names and rounded durations, no content, identity or credentials. It measures local API calls, not all UI rendering or Firestore operations.
