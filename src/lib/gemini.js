import { GoogleGenAI } from '@google/genai'
import { EXTRACT_QUESTIONS_PROMPT, EXTRACT_TOPICS_PROMPT } from './prompts.js'
import {
  MAX_IMAGES_PER_CALL,
  extractDocxText,
  resizeImageToJpeg,
} from './files.js'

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
const RETRY_DELAYS_MS = [2000, 5000, 10000, 20000]
const INLINE_PDF_MAX_BYTES = 4 * 1024 * 1024
export const NETWORK_ERROR_MESSAGE =
  'Network problem while talking to Gemini. Check your internet and try again.'

const NETWORK_ERROR_PATTERNS = [
  'failed to fetch',
  'networkerror',
  'err_connection_closed',
  'err_network',
  'fetch failed',
]

export function isBusyError(error) {
  const text = `${error?.message ?? ''} ${error?.status ?? ''} ${error?.code ?? ''}`
  return text.includes('503') || text.includes('UNAVAILABLE')
}

export function isNetworkError(error) {
  const text =
    `${error?.message ?? ''} ${error?.cause?.message ?? ''} ${error?.code ?? ''}`.toLowerCase()
  return NETWORK_ERROR_PATTERNS.some((pattern) => text.includes(pattern))
}

function normalizeError(error) {
  if (!isNetworkError(error)) return error
  const friendly = new Error(NETWORK_ERROR_MESSAGE)
  friendly.code = 'NETWORK_ERROR'
  friendly.cause = error
  return friendly
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(new Error('Could not read the file.'))
    reader.readAsDataURL(blob)
  })
}

export function safeJsonParse(text) {
  // a. strip markdown code fences
  let clean = String(text ?? '').trim()
  const fence = clean.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
  if (fence) clean = fence[1].trim()

  let lastError = null

  // b. try a normal parse
  try {
    return JSON.parse(clean)
  } catch (error) {
    lastError = error
  }

  // c. repair invalid escapes: a backslash is valid only before " \ / b f n r t,
  // or before u followed by 4 hex digits. Escape all other backslashes.
  try {
    const repaired = clean.replace(/\\(?!(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))/g, '\\\\')
    return JSON.parse(repaired)
  } catch (error) {
    lastError = error
  }

  // d. last try: remove all remaining backslashes
  try {
    return JSON.parse(clean.replace(/\\/g, ''))
  } catch (error) {
    lastError = error
  }

  // e. all attempts failed
  throw lastError
}

const QUESTION_SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      question_no: { type: 'STRING' },
      text: { type: 'STRING' },
      topics: { type: 'ARRAY', items: { type: 'STRING' } },
      marks: { type: 'NUMBER', nullable: true },
      section: { type: 'STRING', enum: ['MCQ', 'Structured', 'Essay'] },
      page: { type: 'INTEGER', nullable: true },
      has_figure: { type: 'BOOLEAN' },
    },
    required: ['question_no', 'text', 'topics', 'section', 'page', 'has_figure'],
  },
}

const TOPIC_SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      topic: { type: 'STRING' },
      subtopics: { type: 'ARRAY', items: { type: 'STRING' } },
    },
    required: ['topic', 'subtopics'],
  },
}

const SEARCH_SCHEMA = {
  type: 'ARRAY',
  items: {
    type: 'OBJECT',
    properties: {
      index: { type: 'INTEGER' },
      reason: { type: 'STRING' },
    },
    required: ['index', 'reason'],
  },
}

const MAX_PARSE_RETRIES = 2

async function generateWithFallback(contents, onStatus, responseSchema) {
  const ai = getClient()
  let lastError = null
  let showedBusy = false

  for (const model of MODELS) {
    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents,
          config: { responseMimeType: 'application/json', responseSchema },
        })

        if (showedBusy) onStatus?.(null)
        return response
      } catch (error) {
        const retryable = isBusyError(error) || isNetworkError(error)
        if (!retryable) throw normalizeError(error)
        lastError = error
        if (attempt === RETRY_DELAYS_MS.length) break
        showedBusy = true
        onStatus?.(
          isNetworkError(error)
            ? 'Network problem, retrying...'
            : 'Gemini is busy, retrying...',
        )
        await sleep(RETRY_DELAYS_MS[attempt])
      }
    }
  }

  if (showedBusy) onStatus?.(null)
  throw normalizeError(lastError)
}

async function buildPdfPart(file) {
  if ((file?.size ?? 0) <= INLINE_PDF_MAX_BYTES) {
    const base64 = await blobToBase64(file)
    return { inlineData: { mimeType: 'application/pdf', data: base64 } }
  }

  const ai = getClient()
  try {
    const uploaded = await ai.files.upload({
      file,
      config: { mimeType: 'application/pdf' },
    })
    let info = uploaded
    while (info?.state && info.state !== 'ACTIVE') {
      if (info.state === 'FAILED') {
        throw new Error('Could not read this PDF.')
      }
      await sleep(2000)
      info = await ai.files.get({ name: uploaded.name })
    }
    return {
      fileData: { mimeType: 'application/pdf', fileUri: info?.uri ?? uploaded.uri },
    }
  } catch (error) {
    throw normalizeError(error)
  }
}

function questionKey(question) {
  const no = String(question?.question_no ?? '').trim().toLowerCase()
  if (no) return `no:${no}`
  return `text:${String(question?.text ?? '').trim().toLowerCase().slice(0, 80)}`
}

function mergeMissingQuestions(existing, extra) {
  const seen = new Set(existing.map(questionKey))
  const merged = [...existing]
  for (const question of extra) {
    const key = questionKey(question)
    if (seen.has(key)) continue
    seen.add(key)
    merged.push(question)
  }
  return merged
}

async function generateJsonWithRetry(
  contents,
  onStatus,
  { responseSchema, validate, errorMessage },
) {
  let lastError = null

  for (let attempt = 0; attempt <= MAX_PARSE_RETRIES; attempt += 1) {
    const response = await generateWithFallback(contents, onStatus, responseSchema)
    const text = response.text

    try {
      const parsed = safeJsonParse(text)
      if (!validate(parsed)) {
        throw new Error('Unexpected AI response shape.')
      }
      return { parsed, response }
    } catch (error) {
      lastError = error
      if (attempt < MAX_PARSE_RETRIES) {
        onStatus?.('Fixing the AI response, retrying...')
      }
    }
  }

  onStatus?.(null)
  const error = new Error(errorMessage)
  error.code = 'PARSE_FAILED'
  error.cause = lastError
  throw error
}

const COMPLETENESS_PROMPT = (existingSummary) => `You are checking an exam paper file for missing questions.
Here is the JSON list of questions already extracted:
${existingSummary}

Compare this list with the full file. Return ONLY a JSON array of questions that are in the file but missing from the list, using the same object shape. If none are missing, return [].
If the file is a set of images, page is the image number (1 for the first image, 2 for the second...). Otherwise page is null.
Write all math in plain text. Do NOT use LaTeX or backslashes. Use alpha, theta, pi or the symbols α, θ, π; fractions as a/b; powers as x^2; roots as sqrt(x).
No explanation, no markdown fences.`

// Build Gemini content parts for one upload source.
// Returns a list of chunks. Each chunk is a list of parts for one Gemini call.
async function buildSourceChunks(source) {
  const files = source?.files ?? []
  if (files.length === 0) throw new Error('No file to read.')

  if (source.kind === 'pdf') {
    return [[await buildPdfPart(files[0])]]
  }

  if (source.kind === 'images') {
    const parts = []
    for (const file of files) {
      const resized = await resizeImageToJpeg(file)
      const data = await blobToBase64(resized)
      parts.push({ inlineData: { mimeType: 'image/jpeg', data } })
    }
    const chunks = []
    for (let i = 0; i < parts.length; i += MAX_IMAGES_PER_CALL) {
      chunks.push(parts.slice(i, i + MAX_IMAGES_PER_CALL))
    }
    return chunks
  }

  let text = ''
  if (source.kind === 'text') {
    text = await files[0].text()
  } else if (source.kind === 'docx') {
    text = await extractDocxText(files[0])
  } else {
    throw new Error('This file type is not supported. Please export it as a PDF.')
  }

  if (!text.trim()) throw new Error('This file is empty.')
  return [[{ text }]]
}

function imageChunkNote(count) {
  return `This upload is a set of ${count} image(s) of one document, in order. Number them 1 to ${count}. The "page" field of each question must be the image number where the question starts (1 for the first image, 2 for the second...).`
}

function shiftQuestionPages(questions, offset) {
  if (!offset) return questions
  return questions.map((q) => {
    const page = Number(q?.page)
    if (!Number.isFinite(page) || page <= 0) return q
    return { ...q, page: page + offset }
  })
}

export async function extractQuestions(source, paperName, allowedTopics = [], onStatus) {
  onStatus?.('Reading paper...')
  const chunks = await buildSourceChunks(source)
  const isImages = source?.kind === 'images'

  let questions = []
  let warning = false
  let firstResponse = null

  for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex += 1) {
    const chunkParts = chunks[chunkIndex]
    const offset = isImages ? chunkIndex * MAX_IMAGES_PER_CALL : 0
    const note = isImages ? imageChunkNote(chunkParts.length) : ''
    const promptText = note
      ? `${note}\n\n${EXTRACT_QUESTIONS_PROMPT(allowedTopics)}`
      : EXTRACT_QUESTIONS_PROMPT(allowedTopics)

    if (chunks.length > 1) {
      onStatus?.(`Reading part ${chunkIndex + 1} of ${chunks.length}...`)
    }

    const { parsed: initial, response } = await generateJsonWithRetry(
      [
        {
          role: 'user',
          parts: [...chunkParts, { text: promptText }],
        },
      ],
      onStatus,
      {
        responseSchema: QUESTION_SCHEMA,
        validate: Array.isArray,
        errorMessage: 'Could not read this paper, please click Re-extract',
      },
    )

    if (!firstResponse) firstResponse = response

    let part = shiftQuestionPages(initial, offset)

    try {
      onStatus?.('Checking for missing questions...')
      const summary = JSON.stringify(
        initial.map((q) => ({
          question_no: q?.question_no ?? '',
          text: String(q?.text ?? '').slice(0, 120),
        })),
      )
      const { parsed: extra } = await generateJsonWithRetry(
        [
          {
            role: 'user',
            parts: [...chunkParts, { text: COMPLETENESS_PROMPT(summary) }],
          },
        ],
        onStatus,
        {
          responseSchema: QUESTION_SCHEMA,
          validate: Array.isArray,
          errorMessage: 'Could not check for missing questions.',
        },
      )
      part = mergeMissingQuestions(part, shiftQuestionPages(extra, offset))
    } catch (error) {
      if (isNoKeyError(error)) throw error
      warning = true
    }

    questions = mergeMissingQuestions(questions, part)
  }

  console.log('finishReason:', firstResponse?.candidates?.[0]?.finishReason)
  console.log('usageMetadata:', firstResponse?.usageMetadata)
  console.log('parsed questions:', questions.length)

  return {
    questions: questions.map((q) => ({ ...q, paper_name: paperName })),
    warning,
  }
}

export async function extractTopicsFromNotes(source, onStatus) {
  const chunks = await buildSourceChunks(source)
  const isImages = source?.kind === 'images'
  const byTopic = new Map()

  for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex += 1) {
    const chunkParts = chunks[chunkIndex]
    if (chunks.length > 1) {
      onStatus?.(`Reading part ${chunkIndex + 1} of ${chunks.length}...`)
    }
    const note = isImages ? `${imageChunkNote(chunkParts.length)}\n\n` : ''

    const { parsed } = await generateJsonWithRetry(
      [
        {
          role: 'user',
          parts: [...chunkParts, { text: `${note}${EXTRACT_TOPICS_PROMPT}` }],
        },
      ],
      onStatus,
      {
        responseSchema: TOPIC_SCHEMA,
        validate: Array.isArray,
        errorMessage: 'Could not read this note, please upload it again.',
      },
    )

    for (const item of parsed) {
      const topic = String(item?.topic ?? '').trim()
      if (!topic) continue
      const key = topic.toLowerCase()
      const existing = byTopic.get(key)
      const subtopics = Array.isArray(item?.subtopics)
        ? item.subtopics.map((sub) => String(sub).trim()).filter(Boolean)
        : []
      if (!existing) {
        byTopic.set(key, { topic, subtopics: [...new Set(subtopics)] })
      } else {
        for (const sub of subtopics) {
          if (!existing.subtopics.some((s) => s.toLowerCase() === sub.toLowerCase())) {
            existing.subtopics.push(sub)
          }
        }
      }
    }
  }

  return [...byTopic.values()]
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

  const { parsed } = await generateJsonWithRetry(
    [{ role: 'user', parts: [{ text: prompt }] }],
    onStatus,
    {
      responseSchema: SEARCH_SCHEMA,
      validate: Array.isArray,
      errorMessage: 'Could not read the AI search result.',
    },
  )

  return parsed
    .map((item) => {
      const index = Number(item?.index)
      const question = Number.isInteger(index) ? questions[index] : null
      if (!question) return null
      return { ...question, reason: String(item?.reason ?? '').trim() }
    })
    .filter(Boolean)
}
