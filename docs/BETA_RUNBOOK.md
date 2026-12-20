# Zrizin private beta release runbook

The GitHub beta branch is `agent/new-year-beta-hardening`. Do not treat a successful Vercel build alone as a release approval.

## Hard launch gates

- Frontend tests, build, lint, SQL replay/tests and browser smoke tests pass.
- Audit high/critical vulnerabilities; do not waive security gate simply to ship.
- Verify hosted project is healthy and has the same required RPC/schema as the tested branch. Do not blindly apply older migrations to a drifted hosted database.
- Set the production Supabase project URL and matching publishable browser key before promoting. Never expose service-role keys.
- Set Supabase Auth Site URL to the chosen public site; allow exact callback paths/origins. For the beta: https://habit-head-to-head-git-agent-new-39a346-mmfblum-4904s-projects.vercel.app and its /auth callback. Keep email confirmation enabled.
- Configure authenticated custom SMTP (e.g. Resend with verified sender domain) in the Supabase dashboard. Disable provider link tracking for auth links. Verify a non-team-member can receive both verification and recovery emails.
- Confirm external friends can open the site without a Vercel login. Use deployment protection appropriate to the private beta, and share invitations only with the agreed group.
- Confirm backups, restore process, rate limits, support contact, and privacy/terms before public launch.

## Tester quick start

1. Open the beta URL on your phone or laptop. Use Sign Up with your own email, confirm the email, and sign in.
2. Create a league (head-to-head, leaderboard, or solo); Classic Zrizin is preloaded and you can customize the scorecard before kickoff.
3. Copy/share your invitation link with friends. Friends must confirm email and join via the invitation before the official season begins.
4. A commissioner starts a multiplayer season once at least two people have joined. Preseason opens immediately; official competition begins Sunday. Solo begins immediately.
5. Log your own daily tasks honestly. Edit an existing check-in to correct a mistake. Scores are server-calculated.
6. Check the weekly matchup/leaderboard, feed and recap. Send the founder any bug report with device, browser, page, what you expected and what happened. Do not send passwords, verification links or personal health data.
7. iOS Safari: Share > Add to Home Screen. Android Chrome: menu > Add to Home screen/Install app if offered.

## Friend-test script

Test with separate fresh accounts; do not use the same user on multiple devices for the two players. Test login/logout and refresh, invalid/duplicate invitation, creating both league formats, custom tasks, correct/undo check-ins, two simultaneous edits, preseason, locked weeks, weekly rollover, profile and mobile navigation. Test reset links in the same and a separate browser. Test with two time zones. Record pass/fail and exact reproduction. Confirm one real Sunday rollover before public launch.

## Rollback

Keep the last verified deployment and commit. If a frontend regression occurs, redeploy the last verified commit. Database migrations require a separate reviewed rollback or forward fix; never reset a hosted database or delete existing user data to fix a deployment.
