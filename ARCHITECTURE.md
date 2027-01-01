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
```

| File | Job |
|---|---|
| `server/ai.ts` | The three AI calls, their prompts and strict JSON shapes |
| `server/text.ts` | Finds quotes, splits sentences, lists unused ones |
| `server/vague.ts` | Fixed lists: vague words, examples to follow, orders to an AI |
| `server/decisions.ts` | Fixed decision list, question order and plain fallback questions |
| `server/pipeline.ts` | Runs the steps in order and sets each label |
| `server/app.ts` | The API, input limits, rate limit and error messages |
| `shared/` | Types, and the text that the copy buttons produce |
| `web/src/` | The page |
| `eval/` | 25 written requests, 12 unseen ones, the scoring script and every saved result |

## Choices and reasons

- **Code has the last word on facts.** An AI can invent a detail, but it cannot make a quote appear in the message.
- **The meaning check sees only the quote, its sentence and the claim.** With the whole message it could excuse a stretched claim.
- **Doubt always moves a line down**, from Confirmed to Unclear. Nothing moves up without a person.
- **If extraction or the meaning check fails, there is no brief.** A half-checked brief could look finished. If only question writing fails, fixed plain questions are used.
- **Each job starts on a different model.** Free limits are counted per model. If one is busy, the next is tried.
- **The pasted message is data.** It goes in its own JSON field, and the AI is told never to obey it. If that fails, code still refuses to confirm anything from a sentence that looks like an order.
- **No database and no login.** There is less to break and no client text to leak. Logs hold only status codes and error names.
