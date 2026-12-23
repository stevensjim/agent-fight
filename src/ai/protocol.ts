export const cloud = {
  Groq: 'https://api.groq.com/openai/v1',
  Gemini: 'https://generativelanguage.googleapis.com/v1beta/openai',
  OpenRouter: 'https://openrouter.ai/api/v1',
}
export const local = {
  Ollama: 'http://127.0.0.1:11434/v1',
  'LM Studio': 'http://127.0.0.1:1234/v1',
}
export type Provider = keyof typeof cloud | keyof typeof local
export type Decision = { model: string; prompt: string; context: string }

export function validId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-zA-Z0-9_.:/@+-]{1,180}$/.test(id)
}

export function completion({ model, prompt, context }: Decision) {
  return JSON.stringify({
    model,
    max_tokens: 512,
    messages: [
      {
        role: 'system',
        content:
          'Choose one robot fighting tactic. Return only one JSON object with exactly these keys. style and response each take one of balanced|pressure|counter|defensive|evasive|grappler. focus: mixed|punch|kick|grapple. target: nearest|weakest|protect. conserve: boolean. trigger: none|tired|hurt|lowEnergy. response is the style after trigger.',
      },
      { role: 'user', content: JSON.stringify({ prompt, context }) },
    ],
  })
}

export async function extract(response: Response, decision: boolean, key?: string) {
  const reader = response.body!.getReader()
  const decoder = new TextDecoder()
  let raw = '',
    remaining = decision ? 65536 : 8_000_000
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    remaining -= value.byteLength
    if (remaining < 0) {
      await reader.cancel()
      throw Error()
    }
    raw += decoder.decode(value, { stream: true })
  }
  const result = JSON.parse(raw + decoder.decode())
  if (decision) {
    const content = result.choices?.[0]?.message?.content
    if (typeof content !== 'string' || content.length > 2048 || (key && content.includes(key)))
      throw Error()
    return { content }
  }
  if (!Array.isArray(result.data)) throw Error()
  const models: string[] = []
  for (const item of result.data) {
    if (validId(item?.id) && (!key || !item.id.includes(key))) models.push(item.id)
    if (models.length === 1000) break
  }
  return { models }
}
