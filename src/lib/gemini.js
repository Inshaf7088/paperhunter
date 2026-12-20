import { GoogleGenAI } from '@google/genai'
import { EXTRACT_QUESTIONS_PROMPT, EXTRACT_TOPICS_PROMPT } from './prompts.js'

export const GEMINI_KEY_STORAGE = 'paperhunter_gemini_key'
export const NO_GEMINI_KEY_MESSAGE =
  'Add your free Gemini API key in Settings to use AI features'

export function getGeminiApiKey() {
  try {
    return (window.localStorage.getItem(GEMINI_KEY_STORAGE) ?? '').trim()
  } catch {
    return ''
  }
}

export function hasGeminiApiKey() {
  return getGeminiApiKey().length > 0
}

let cachedClient = null
let cachedKey = ''

function getClient() {
  const apiKey = getGeminiApiKey()
  if (!apiKey) {
    const error = new Error(NO_GEMINI_KEY_MESSAGE)
    error.code = 'NO_GEMINI_KEY'
    throw error
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({ apiKey })
    cachedKey = apiKey
  }
  return cachedClient
}

export function isNoKeyError(error) {
  return error?.code === 'NO_GEMINI_KEY' || error?.message === NO_GEMINI_KEY_MESSAGE
}

const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash']
const RETRY_DELAYS_MS = [3000, 6000, 9000]

export function isBusyError(error) {
  const text = `${error?.message ?? ''} ${error?.status ?? ''} ${error?.code ?? ''}`
  return text.includes('503') || text.includes('UNAVAILABLE')
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result.split(',')[1])
    reader.onerror = () => reject(new Error('Could not read the PDF file.'))
    reader.readAsDataURL(file)
  })
}

async function generateWithFallback(contents, onStatus) {
  const ai = getClient()
  let lastError = null

  for (const model of MODELS) {
    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents,
          config: { responseMimeType: 'application/json' },
        })

        return response
      } catch (error) {
        if (!isBusyError(error)) throw error
        lastError = error
        if (attempt === RETRY_DELAYS_MS.length) break
        onStatus?.('Gemini is busy, retrying...')
        await sleep(RETRY_DELAYS_MS[attempt])
        onStatus?.(null)
      }
    }
  }

  throw lastError
}

export async function extractQuestions(file, paperName, allowedTopics = [], onStatus) {
  const base64 = await fileToBase64(file)

  const response = await generateWithFallback(
    [
      {
        role: 'user',
        parts: [
          { inlineData: { mimeType: 'application/pdf', data: base64 } },
          { text: EXTRACT_QUESTIONS_PROMPT(allowedTopics) },
        ],
      },
    ],
    onStatus,
  )

  const text = response.text
  const questions = JSON.parse(text)
  console.log('finishReason:', response.candidates?.[0]?.finishReason)
  console.log('usageMetadata:', response.usageMetadata)
  console.log('response.text.length:', text.length)
  console.log('parsed questions:', questions.length)
  return questions.map((q) => ({ ...q, paper_name: paperName }))
}

export async function extractTopicsFromNotes(file, onStatus) {
  const base64 = await fileToBase64(file)

  const response = await generateWithFallback(
    [
      {
        role: 'user',
        parts: [
          { inlineData: { mimeType: 'application/pdf', data: base64 } },
          { text: EXTRACT_TOPICS_PROMPT },
        ],
      },
    ],
    onStatus,
  )

  const parsed = JSON.parse(response.text)
  if (!Array.isArray(parsed)) {
    throw new Error('Could not understand the AI response.')
  }

  return parsed
    .map((item) => ({
      topic: String(item?.topic ?? '').trim(),
      subtopics: Array.isArray(item?.subtopics)
        ? item.subtopics.map((sub) => String(sub).trim()).filter(Boolean)
        : [],
    }))
    .filter((item) => item.topic)
}

export async function aiSearchQuestions(userQuery, questions, studiedTopics = [], onStatus) {
  const list = questions
    .map((question, index) => {
      const topics = Array.isArray(question.topics) ? question.topics.join(', ') : ''
      const text = String(question.text ?? '').slice(0, 200)
      return `${index} | ${topics} | ${text}`
    })
    .join('\n')

  const studiedList = Array.isArray(studiedTopics) ? studiedTopics.filter(Boolean) : []
  const studiedRule =
    studiedList.length > 0
      ? `\nThe student studied these exact topics from their lecture notes: ${studiedList.join(', ')}.\nMatch questions against these topics too, and prefer questions whose topics match them.`
      : ''

  const prompt = `You are helping a university student find past-paper questions.
The student wrote: ${userQuery}
(The student may use Tamil, English or Tanglish, and may have spelling mistakes. Understand the intent.)${studiedRule}
Below is a list of questions as: index | topics | text.
${list}
Return ONLY a JSON array of objects: {index: number, reason: string (max 10 words)} for EVERY question related to the topic the student mentioned, including indirectly related ones (e.g. a humidity topic also matches sound speed in humid air).
Sort by relevance, most relevant first. If nothing is related, return []. No markdown.`

  const response = await generateWithFallback(
    [{ role: 'user', parts: [{ text: prompt }] }],
    onStatus,
  )

  const parsed = JSON.parse(response.text)
  if (!Array.isArray(parsed)) {
    throw new Error('Could not understand the AI response.')
  }

  return parsed
    .map((item) => {
      const index = Number(item?.index)
      const question = Number.isInteger(index) ? questions[index] : null
      if (!question) return null
      return { ...question, reason: String(item?.reason ?? '').trim() }
    })
    .filter(Boolean)
}
