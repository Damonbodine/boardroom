# BoardRoom

Board governance for nonprofits: meetings and agendas, motions and roll-call votes, minutes, action items, committees and board documents, plus AI helpers for minutes, briefings, follow-ups and motion impact.

Built with Next.js 16 (App Router), Clerk for sign-in, and Convex for the database and backend functions.

## Roles

- **Admin:** full access, manages users, roles and activation, approves minutes and runs votes.
- **Staff:** schedules meetings, builds agendas, uploads documents (including confidential ones), drafts minutes and action items.
- **BoardMember:** reads meetings and non-confidential documents, moves and seconds motions, votes, updates their own action items.

New sign-ups get an inactive Board Member account and see a "Waiting for access" screen until an Admin activates them in Settings > Users. People an Admin adds ahead of time are linked on their first sign-in with the same verified email.

## Local development

```bash
npm ci
cp .env.example .env.local   # fill in your dev Convex and Clerk values
npx convex dev               # pushes functions and keeps them in sync
npm run dev
```

## Production setup

1. **Clerk:** create a production instance on your own domain, add a JWT template named `convex`, and copy its issuer URL.
2. **Convex:** create a production deployment, then:
   ```bash
   npx convex env set CLERK_JWT_ISSUER_DOMAIN https://clerk.<your-domain> --prod
   npx convex env set OPENROUTER_API_KEY ... --prod
   npx convex env set OPENROUTER_MODEL ... --prod   # optional, overrides the default free model
   npx convex deploy
   ```
3. **Vercel:** set the variables in `.env.example` for Production, pointing at the production Convex URL and the `pk_live_`/`sk_live_` Clerk keys.
4. **First admin:** sign in once on the live site, then activate yourself from the CLI:
   ```bash
   npx convex run users:activateAdmin '{"email":"you@yourorg.org"}' --prod
   ```
   After that, manage everyone else from the app.

Sample data for a dev deployment: `npx convex run seed:seedAll`.
