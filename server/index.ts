import { groq } from './ai.ts'
import { createApp } from './app.ts'

const port = Number(process.env.PORT) || 8787
createApp(groq).listen(port, () => {
  console.log(`AskFirst is running on http://localhost:${port}`)
  if (!process.env.GROQ_API_KEY) console.log('GROQ_API_KEY is empty. Add it to the .env file to make briefs.')
})
