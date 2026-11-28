# Smart Ask AccordAI: screenshots

Taken on 29 November 2026 with this branch's frontend (`next dev`) and the backend branch `claude/ai-smart-ask-85a762`
answering on a local copy of the KNT demo books (fresh KNT reset, today 2026-11-27).

How they were made: Playwright (Microsoft Edge) stubbed `/api/auth/me` with the KNT local admin and forwarded
`/api/assistant/*` to the backend's real `services.assistant.agent.ask` on the local database. Every other API call
was answered with a 404, which is why the report behind the panel says "Not available in this preview". No model
key was configured on that machine, so book answers carry the "Answered without the AI model" badge and their text
is the server-written table; with the Groq key set (UAT), a routed question is worded by the model in one call.
Small talk, guide answers, refusals and "not yet" never use the model.

| File | What it shows |
|---|---|
| `01-empty-panel.png` | Empty panel with page suggestions and "See everything I can answer" |
| `02-greeting-capabilities.png` | "hi": a friendly reply and the topics card (no refusal) |
| `03-capabilities-card.png` | "What can you do?": topics with clickable example questions, including the largest supplier |
| `04-follow-up-chain-why.png` | "How much profit did we make in October?", "And September?", then "Why?" (August vs September) |
| `05-follow-up-chain-start.png` | The start of the same chain |
| `06-tool-sales-by-customer.png` | `sales_by_customer` as ranking bars with the period total |
| `07-tool-cash-in-out-by-month.png` | `cash_in_out_by_month` as a monthly trend with two series |
| `08-tool-trial-balance.png` | `trial_balance`: the largest balances as a table (Dr/Cr) |
| `09-tool-top-overdue.png` | `top_overdue`: customers who owe the most overdue |
| `10-help-guide-answer.png` | A guide answer with "From the AccordAI guide" and its link |
| `11-unknown-closest-questions.png` | "Tell me a joke": "I can't answer that yet" with the three closest questions |
| `12-refusal-unchanged.png` | An owner-rule refusal (post a bill), unchanged |
| `13-dark-trend.png` | The trend in the dark theme |
| `14-mobile-greeting.png`, `15-mobile-ranking.png` | Phone width (390 px) |
