# AskFirst

Paste a vague client message. Get a clear draft brief that shows what is **Confirmed**, **Unclear** and **Missing**, and the questions to ask before you quote a price.

Made by team Synaptec for the MeetAndHack Hackathon (BriefReady problem statement).

## The problem

Clients write things like "we need a modern website, quickly". If a freelancer guesses the rest, the work is done twice. AskFirst never guesses. Every detail it shows carries the client's exact words, and everything else becomes a question.

## Start it

You need Node.js 22 or newer and a free key from https://console.groq.com/keys.

```bash
npm install
cp .env.example .env
```

Put your key in `.env`, then start everything with one command:

```bash
npm run dev
```

Open http://localhost:5173.

| Variable | Needed | What it does |
|---|---|---|
| `GROQ_API_KEY` | Yes | Lets the server use the AI. It never reaches the browser. |
| `PORT` | No | Server port. Default 8787. |
| `ALLOWED_ORIGIN` | No | Lets a web page on another address call the API. |
| `VITE_API_URL` | No | Set when building the page, if the API is on another address. |

To run it like the live site, use `npm run build` and then `npm start`. The server then serves the page too, on http://localhost:8787.

## What it does

- Makes a draft brief from one pasted message. You can edit, add and remove lines.
- Labels every line Confirmed, Unclear or Missing, in words and symbols as well as colour.
- Highlights the client's exact words for every Confirmed and Unclear line.
- Always marks words such as "modern", "simple" and "ASAP" as Unclear.
- Lists any sentence it did not use under "Not used: please check".
- Builds a deliverables checklist from Confirmed lines only.
- Writes up to 7 questions, most important first.
- Marks your edits as yours, never as the client's words.
- Copies the brief or the questions. It never sends anything.
- Keeps drafts in your browser only.

## How a detail gets its label

1. The AI lists details, each with a quote.
2. **Code** looks for the quote in the message, ignoring only spacing, capitals and the style of quote marks. Not found means it is thrown away.
3. **Code** checks a fixed list of vague words. Those are always Unclear.
4. A **second AI check** sees only the quote and the claim. If it is not sure, the line becomes Unclear.
5. **Code** compares the result with a fixed list of decisions. Anything not mentioned becomes Missing.

More detail is in [ARCHITECTURE.md](ARCHITECTURE.md).

## Testing

```bash
npm test
npm run typecheck
npm run eval
```

- `npm test` runs 27 automatic tests with a stand-in AI. They need no key.
- `npm run eval` sends 25 written requests to the real AI and saves every result in `eval/results.json`. It takes about 6 minutes, because it waits between requests to stay inside the free limits.

**Real AI results:** not run yet. They will be added here, including the failures.

The 25 requests are invented. Their expected labels were drafted with AI help and still need a human check.

## Limits

- The checks reduce mistakes, but the AI can still choose a wrong label. Read the brief before you use it.
- The vague-word list is English only. Other languages can be pasted but have not been tested with the real AI.
- Free AI limits are small. When they run out, AskFirst says so and keeps your text.
- The message goes to Groq to be read. Remove private details first.
- A draft is not an agreement or a contract.

## What changed from the proposal

- The two rounds were joined, so three planned extras moved to the roadmap.
- The "Checks by code" box shows what was checked and removed in words, instead of a "4 of 4" count.

## Roadmap

1. **Client reply merge.** Paste the client's answers and update the same brief, because that is the next thing a freelancer does.
2. **Hinglish and Tanglish.** Many Indian clients write this way, and the vague-word list must cover it.
3. **Version history and PDF.** So both sides can see what changed and agree on one copy.

## AI use

Groq-hosted open models run inside the product. The code, tests and documents were written with the help of Claude Code.

## Licence

MIT
