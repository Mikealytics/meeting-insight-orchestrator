# Publish Checklist

Use this checklist before pushing Meeting Insight Orchestrator to a public repository.

## Security And Privacy

- [ ] Verify no real secrets remain in tracked files.
- [ ] Verify `.env` is ignored.
- [ ] Verify [`.env.example`](/Users/mijoyce/Code/2026/GetTranscript/.env.example) contains placeholders only.
- [ ] Verify no customer data, transcript text, meeting metadata, or encrypted local state remains in the repo.
- [ ] Verify diagnostics responses remain redacted.
- [ ] Verify production and debug logs are acceptable for public review.

## Documentation And Startup

- [ ] Verify the README works from a clean clone.
- [ ] Verify all required environment variables are documented.
- [ ] Verify the recommended local startup path works as written.
- [ ] Verify compose startup works as written.
- [ ] Verify package scripts run as documented.

## Product Review

- [ ] Verify the app builds and starts cleanly.
- [ ] Verify no raw internal IDs are exposed unnecessarily in the UI.
- [ ] Verify the meetings table remains compact and professional.
- [ ] Verify transcript-unavailable and connection-failure states are understandable.

## Portfolio Presentation

- [ ] Verify visible naming consistently uses Meeting Insight Orchestrator.
- [ ] Verify the selected license is the intended public license.
- [ ] Add screenshots if desired for portfolio presentation.
