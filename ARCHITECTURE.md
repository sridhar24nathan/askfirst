# Architecture

```
Browser (React)                      Server (Express)                    Groq
 paste message  ── POST /api/brief ─▶ 1 extract ───────────────────────▶ AI
                                      2 find each quote       (code)
                                      3 vague words, conflicts (code)
                                      4 meaning check ─────────────────▶ AI
                                      5 find missing decisions (code)
                                      6 write questions ───────────────▶ AI
 edit, copy     ◀──── brief ───────── 7 list unused sentences  (code)
 drafts in localStorage               stores nothing

 paste reply    ── POST /api/reply ─▶ steps 1 to 4, 6 and 7 on the reply, with the open questions
 join to brief  ◀──── details ─────── stores nothing
 download       ── POST /api/pdf ───▶ draws the PDF           (code)

Only for people who choose an account:

 Browser ── log in, own briefs ─────▶ Supabase (login, database with row rules)
         ── sign up, reset, delete ─▶ Supabase function "account"
```

| File | Job |
|---|---|
| `server/ai.ts` | The AI calls, their prompts and strict JSON shapes |
| `server/text.ts` | Finds quotes, splits sentences, lists unused ones |
| `server/vague.ts` | Fixed lists: vague words, examples to follow, orders to an AI |
| `server/languages.ts` | The Tamil and Hindi words used by these checks. The AI gets extra language instructions only for such messages, so English ones are read as before |
| `server/decisions.ts` | Fixed decision list, question order and plain fallback questions |
| `server/pipeline.ts` | Runs the steps in order and sets each label |
| `server/pdf.ts`, `server/fonts/` | Draws the PDF with PDFKit and the Noto Sans fonts (SIL Open Font License) |
| `server/app.ts` | The API, input limits, rate limit and error messages |
| `shared/merge.ts` | Joins a reply to the brief with fixed rules. No AI |
| `shared/content.ts` | Finds which of text, photos and logo nobody spoke about. No AI |
| `shared/pages.ts` | Reads page counts and decides if the page names are still missing. No AI |
| `shared/history.ts` | Versions, what changed between them, and bringing one back |
| `shared/` | Types, and the text that the copy buttons produce |
| `web/src/` | The page |
| `web/src/scene.ts` | The 3D engine (Three.js): one scene sorts any message into blocks, one floats vague words behind the other pages. Loaded after the text. People who ask for less motion, or have no WebGL, get a still version |
| `web/src/Landing.tsx`, `Sorter.tsx` | The first page, and the 3D stage at the top of every brief |
| `web/src/cloud.ts` | Keeps the briefs on screen and in the account the same, and retries failed saves |
| `web/src/request.ts` | Asks for a brief, and tries again twice if the connection drops or the server is restarting |
| `web/src/account.ts` | Talks to the account service. Loaded only when someone uses an account |
| `supabase/` | Database tables and rules, and the `account` function |
| `.github/workflows/stay-awake.yml` | Opens the site every few minutes until 17 January 2027, so the free server rarely sleeps during judging |
| `eval/accounts.ts` | 27 checks on the real account service |
| `eval/` | 25 written requests, 12 unseen ones, 24 in Tamil and Hindi, 20 client replies, the scoring script and every saved result |

## Choices and reasons

- **Code has the last word on facts.** An AI can invent a detail, but it cannot make a quote appear in the message.
- **The meaning check sees only the quote, its sentence and the claim.** With the whole message it could excuse a stretched claim.
- **Doubt always moves a line down**, from Confirmed to Unclear. Only a person, or the client's own reply, can move it up.
- **A reply never replaces a Confirmed line without showing it.** The line becomes Unclear, shows both answers, and a question asks which is right.
- **Versions are saved inside the brief.** They follow the brief to the account or stay in the browser with it, with no new table.
- **If extraction or the meaning check fails, there is no brief.** A half-checked brief could look finished. If only question writing fails, fixed plain questions are used.
- **Each job starts on a different model.** Free limits are counted per model. If one is busy, the next is tried.
- **The pasted message is data.** It goes in its own JSON field, and the AI is told never to obey it. If that fails, code still refuses to confirm anything from a sentence that looks like an order.
- **An account is optional, and the brief maker does not depend on it.** If the account service is down, people can still make briefs. Our own server still stores no client text, and its logs hold only error names.
- **The database enforces privacy, not the page.** Each row belongs to one person, and the database refuses everyone else. The key in the page is public by design.
- **Username and recovery code instead of email.** The free email service sends only to our own team, so reset emails would not reach users. It also means we collect no email addresses. Supabase needs an email field, so it holds `name@users.askfirst.invalid`, which can never receive mail.
- **Recovery codes are random (120 bits), shown once and stored only as a hash.** Using one makes a new one and logs out every device.
- **Briefs made without an account are never uploaded without asking.** The person chooses to move them.
