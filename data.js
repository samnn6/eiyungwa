// DEMO FIXTURES. These are sample records, not live data.
// In a connected build, the app replaces this file's content with the
// authenticated cloud snapshot (see README.md, "Connecting to the cloud").
window.ITACHI_FIXTURES = {
  demo: true,
  snapshotAt: '2026-12-22T14:40:00+05:30',

  priorities: [
    { text: 'Reply to Sponsor A before 18:00 today', kind: 'Confirmed', src: 'Mail thread t-204 (sample)' },
    { text: 'Thursday video thumbnail still needs approval', kind: 'Confirmed', src: 'Pipeline sheet (sample)' },
    { text: 'Editing the Thursday video will likely take about 3 hours', kind: 'Estimate', src: 'Past edit durations (sample)' }
  ],

  deadlines: [
    { when: 'Today 18:00', text: 'Sponsor A reply' },
    { when: 'Thu 24 Dec', text: 'Thursday video publish slot' }
  ],

  blockers: [
    { text: 'Invoice is marked sent, but payment is not confirmed', kind: 'Fact', src: 'Invoice sheet (sample)' }
  ],

  pipeline: [
    { title: 'Thursday video: desk setup', stage: 'EDITING', due: 'Thu 24 Dec', next: 'Send thumbnail for approval', src: 'Pipeline sheet (sample)' },
    { title: 'Sponsor A integration', stage: 'SCRIPT', due: 'Fri 8 Jan', next: 'Confirm deliverables in writing', src: 'Mail thread t-204 (sample)' },
    { title: 'GPU comparison', stage: 'RESEARCH', due: 'Sat 16 Jan', next: 'Collect specification sources', src: 'Research notes (sample)' }
  ],

  sponsorSummary:
    'Sponsor A has one integration in script stage. The reply due today should confirm deliverables. The invoice is marked sent, but payment is not confirmed.',

  // params = what the owner sees and approves. The server copy starts identical.
  approvals: [
    {
      id: 'ap-1',
      action: 'Create email draft reply',
      target: 'Sponsor A, thread t-204',
      scope: 'Draft only. Nothing is sent.',
      limits: 'One draft, 120 words maximum',
      params: { thread: 't-204', kind: 'draft', words: 120 },
      expiresInH: 24
    },
    {
      id: 'ap-2',
      action: 'Move work block',
      target: 'Calendar: Editing block',
      scope: 'Inside work hours, today only',
      limits: 'Cannot overlap personal time',
      params: { from: '16:00', to: '17:00' },
      expiresInH: 12
    }
  ]
};
