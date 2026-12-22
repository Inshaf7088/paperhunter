import { openDB } from 'idb'

const dbPromise = openDB('paperhunter', 3, {
  upgrade(db, oldVersion) {
    if (oldVersion < 1) {
      db.createObjectStore('subjects', { keyPath: 'id' })

      const papers = db.createObjectStore('papers', { keyPath: 'id' })
      papers.createIndex('subjectId', 'subjectId')

      const questions = db.createObjectStore('questions', { keyPath: 'id' })
      questions.createIndex('subjectId', 'subjectId')
      questions.createIndex('paperId', 'paperId')
    }

    if (oldVersion < 2) {
      const notes = db.createObjectStore('notes', { keyPath: 'id' })
      notes.createIndex('subjectId', 'subjectId')
    }

    if (oldVersion < 3) {
      db.createObjectStore('files', { keyPath: 'id' })
      db.createObjectStore('searchCache', { keyPath: 'key' })
    }
  },
})

function newId() {
  return crypto.randomUUID()
}

export async function listSubjects() {
  const db = await dbPromise
  const [subjects, papers, questions, notes] = await Promise.all([
    db.getAll('subjects'),
    db.getAll('papers'),
    db.getAll('questions'),
    db.getAll('notes'),
  ])

  return subjects.map((subject) => ({
    ...subject,
    paperCount: papers.filter((p) => p.subjectId === subject.id).length,
    questionCount: questions.filter((q) => q.subjectId === subject.id).length,
    noteCount: notes.filter((n) => n.subjectId === subject.id).length,
  }))
}

export async function getSubject(subjectId) {
  const db = await dbPromise
  return db.get('subjects', subjectId)
}

export async function addSubject(name) {
  const db = await dbPromise
  const subject = { id: newId(), name, createdAt: Date.now() }
  await db.put('subjects', subject)
  return subject
}

export async function renameSubject(subjectId, name) {
  const clean = String(name ?? '').trim()
  if (!clean) throw new Error('Subject name cannot be empty.')
  const db = await dbPromise
  const subject = await db.get('subjects', subjectId)
  if (!subject) throw new Error('Subject not found.')
  const updated = { ...subject, name: clean }
  await db.put('subjects', updated)
  return updated
}

export async function deleteSubject(subjectId) {
  const db = await dbPromise
  const tx = db.transaction(
    ['subjects', 'papers', 'questions', 'notes', 'files', 'searchCache'],
    'readwrite',
  )

  const paperIds = new Set()
  const paperStore = tx.objectStore('papers')
  let paperCursor = await paperStore.index('subjectId').openCursor(subjectId)
  while (paperCursor) {
    paperIds.add(paperCursor.value.id)
    await paperCursor.delete()
    paperCursor = await paperCursor.continue()
  }

  const questionStore = tx.objectStore('questions')
  let questionCursor = await questionStore.index('subjectId').openCursor(subjectId)
  while (questionCursor) {
    await questionCursor.delete()
    questionCursor = await questionCursor.continue()
  }

  const noteStore = tx.objectStore('notes')
  let noteCursor = await noteStore.index('subjectId').openCursor(subjectId)
  while (noteCursor) {
    await noteCursor.delete()
    noteCursor = await noteCursor.continue()
  }

  const files = await tx.objectStore('files').getAll()
  for (const file of files) {
    if (file.subjectId === subjectId || paperIds.has(file.id)) {
      await tx.objectStore('files').delete(file.id)
    }
  }

  await tx.objectStore('subjects').delete(subjectId)
  await tx.objectStore('searchCache').clear()
  await tx.done
}

export async function listPapers(subjectId) {
  const db = await dbPromise
  const papers = await db.getAllFromIndex('papers', 'subjectId', subjectId)
  const questions = await db.getAllFromIndex('questions', 'subjectId', subjectId)
  const fileKeys = new Set(await db.getAllKeys('files'))

  return papers
    .map((paper) => ({
      ...paper,
      questionCount: questions.filter((q) => q.paperId === paper.id).length,
      hasFile: fileKeys.has(paper.id),
    }))
    .sort((a, b) => b.createdAt - a.createdAt)
}

export async function getPaperFileRecord(paperId) {
  const db = await dbPromise
  return (await db.get('files', paperId)) ?? null
}

export async function getPaperFile(paperId) {
  const record = await getPaperFileRecord(paperId)
  return record?.blob ?? null
}

export async function listStoredPaperIds() {
  const db = await dbPromise
  return db.getAllKeys('files')
}

export async function savePaperFile(paperId, subjectId, fileName, blob, extra = {}) {
  const db = await dbPromise
  await db.put('files', {
    id: paperId,
    subjectId,
    fileName,
    blob,
    ...extra,
    createdAt: Date.now(),
  })
}

export async function listQuestions(subjectId) {
  const db = await dbPromise
  return db.getAllFromIndex('questions', 'subjectId', subjectId)
}

export async function listNotes(subjectId) {
  const db = await dbPromise
  const notes = await db.getAllFromIndex('notes', 'subjectId', subjectId)
  return notes.sort((a, b) => b.createdAt - a.createdAt)
}

export async function findNoteByName(subjectId, fileName) {
  const notes = await listNotes(subjectId)
  const key = fileName.trim().toLowerCase()
  return notes.find((note) => note.fileName.trim().toLowerCase() === key) ?? null
}

export async function saveNote(subjectId, fileName, topics) {
  const db = await dbPromise
  const note = {
    id: newId(),
    subjectId,
    fileName,
    topics,
    createdAt: Date.now(),
  }
  await db.put('notes', note)
  return note
}

export async function deleteNote(noteId) {
  const db = await dbPromise
  await db.delete('notes', noteId)
}

export async function savePaper(subjectId, paperName, extracted, options = {}) {
  const { file = null, storedFile = null, paperId = null, createdAt = null } = options
  const db = await dbPromise
  const paper = {
    id: paperId ?? newId(),
    subjectId,
    name: paperName,
    createdAt: createdAt ?? Date.now(),
  }

  const questions = extracted.map((q) => ({
    id: newId(),
    subjectId,
    paperId: paper.id,
    paperName,
    question_no: q.question_no ?? '',
    text: q.text ?? '',
    topics: Array.isArray(q.topics) ? q.topics : [],
    section: q.section ?? 'Structured',
    page: q.page ?? null,
    has_figure: Boolean(q.has_figure),
  }))

  const filePayload = storedFile
    ? {
        fileName: storedFile.fileName,
        kind: storedFile.kind,
        blob: storedFile.blob,
        ...(storedFile.images ? { images: storedFile.images } : {}),
      }
    : file
      ? { fileName: file.name, kind: 'pdf', blob: file }
      : null

  const storeNames = filePayload ? ['papers', 'questions', 'files'] : ['papers', 'questions']
  const tx = db.transaction(storeNames, 'readwrite')
  await tx.objectStore('papers').put(paper)
  for (const question of questions) {
    await tx.objectStore('questions').put(question)
  }
  if (filePayload) {
    await tx.objectStore('files').put({
      id: paper.id,
      subjectId,
      ...filePayload,
      createdAt: paper.createdAt,
    })
  }
  await tx.done

  return { paper, questions }
}

export async function exportData() {
  const db = await dbPromise
  const [subjects, papers, questions, notes] = await Promise.all([
    db.getAll('subjects'),
    db.getAll('papers'),
    db.getAll('questions'),
    db.getAll('notes'),
  ])

  return {
    app: 'paperhunter',
    version: 1,
    exportedAt: new Date().toISOString(),
    subjects,
    papers,
    questions,
    notes: notes.map((note) => ({
      id: note.id,
      subjectId: note.subjectId,
      fileName: note.fileName,
      topics: Array.isArray(note.topics) ? note.topics : [],
      createdAt: note.createdAt,
    })),
  }
}

export function validateBackup(data) {
  if (!data || typeof data !== 'object') {
    throw new Error('The file is not valid PaperHunter data.')
  }
  for (const key of ['subjects', 'papers', 'questions', 'notes']) {
    if (!Array.isArray(data[key])) {
      throw new Error('The file is not valid PaperHunter data.')
    }
  }

  const isText = (value) => typeof value === 'string' && value.trim() !== ''

  const subjectsOk = data.subjects.every((s) => s && isText(s.id) && isText(s.name))
  const papersOk = data.papers.every(
    (p) => p && isText(p.id) && isText(p.subjectId) && isText(p.name),
  )
  const questionsOk = data.questions.every(
    (q) =>
      q &&
      isText(q.id) &&
      isText(q.subjectId) &&
      isText(q.paperName) &&
      typeof q.question_no === 'string' &&
      typeof q.text === 'string',
  )
  const notesOk = data.notes.every(
    (n) =>
      n &&
      isText(n.id) &&
      isText(n.subjectId) &&
      isText(n.fileName) &&
      Array.isArray(n.topics),
  )

  if (!subjectsOk || !papersOk || !questionsOk || !notesOk) {
    throw new Error('The file is not valid PaperHunter data.')
  }

  return data
}

function questionKey(question) {
  return [question.subjectId, question.paperName, question.question_no]
    .map((part) => String(part ?? '').trim().toLowerCase())
    .join('\u0000')
}

export async function importData(rawData, mode = 'merge') {
  const data = validateBackup(rawData)
  const db = await dbPromise
  const storeNames =
    mode === 'replace'
      ? ['subjects', 'papers', 'questions', 'notes', 'files', 'searchCache']
      : ['subjects', 'papers', 'questions', 'notes']
  const tx = db.transaction(storeNames, 'readwrite')

  if (mode === 'replace') {
    for (const storeName of storeNames) {
      await tx.objectStore(storeName).clear()
    }
  }

  const subjectIds = new Set(await tx.objectStore('subjects').getAllKeys())
  const paperIds = new Set(await tx.objectStore('papers').getAllKeys())
  const questionIds = new Set(await tx.objectStore('questions').getAllKeys())
  const noteIds = new Set(await tx.objectStore('notes').getAllKeys())
  const paperKeys = new Set()
  for (const p of await tx.objectStore('papers').getAll()) {
    paperKeys.add(`${p.subjectId}\u0000${p.name}`)
  }
  const noteKeys = new Set()
  for (const n of await tx.objectStore('notes').getAll()) {
    noteKeys.add(`${n.subjectId}\u0000${String(n.fileName).trim().toLowerCase()}`)
  }
  const questionKeys = new Set()
  for (const q of await tx.objectStore('questions').getAll()) {
    questionKeys.add(questionKey(q))
  }

  const counts = { subjects: 0, papers: 0, questions: 0, notes: 0 }

  for (const record of data.subjects) {
    if (subjectIds.has(record.id)) continue
    await tx.objectStore('subjects').put({
      id: record.id,
      name: record.name,
      createdAt: record.createdAt ?? Date.now(),
    })
    subjectIds.add(record.id)
    counts.subjects += 1
  }

  for (const record of data.papers) {
    const key = `${record.subjectId}\u0000${record.name}`
    if (paperIds.has(record.id) || paperKeys.has(key)) continue
    await tx.objectStore('papers').put({
      id: record.id,
      subjectId: record.subjectId,
      name: record.name,
      createdAt: record.createdAt ?? Date.now(),
    })
    paperIds.add(record.id)
    paperKeys.add(key)
    counts.papers += 1
  }

  for (const record of data.questions) {
    const key = questionKey(record)
    if (questionIds.has(record.id) || questionKeys.has(key)) continue
    await tx.objectStore('questions').put({
      id: record.id,
      subjectId: record.subjectId,
      paperId: record.paperId ?? null,
      paperName: record.paperName,
      question_no: record.question_no,
      text: record.text,
      topics: Array.isArray(record.topics) ? record.topics : [],
      section: record.section ?? 'Structured',
      page: record.page ?? null,
      has_figure: Boolean(record.has_figure),
    })
    questionIds.add(record.id)
    questionKeys.add(key)
    counts.questions += 1
  }

  for (const record of data.notes) {
    const key = `${record.subjectId}\u0000${String(record.fileName).trim().toLowerCase()}`
    if (noteIds.has(record.id) || noteKeys.has(key)) continue
    await tx.objectStore('notes').put({
      id: record.id,
      subjectId: record.subjectId,
      fileName: record.fileName,
      topics: record.topics,
      createdAt: record.createdAt ?? Date.now(),
    })
    noteIds.add(record.id)
    noteKeys.add(key)
    counts.notes += 1
  }

  await tx.done
  return counts
}

export async function deletePaper(subjectId, paper) {
  const db = await dbPromise
  const tx = db.transaction(
    ['papers', 'questions', 'files', 'searchCache'],
    'readwrite',
  )

  await tx.objectStore('papers').delete(paper.id)

  let removed = 0
  const questionStore = tx.objectStore('questions')
  const questionIndex = questionStore.index('subjectId')
  let cursor = await questionIndex.openCursor(subjectId)
  while (cursor) {
    const q = cursor.value
    if (q.paperId === paper.id || q.paperName === paper.name) {
      await cursor.delete()
      removed += 1
    }
    cursor = await cursor.continue()
  }

  await tx.objectStore('files').delete(paper.id)
  await tx.objectStore('searchCache').clear()
  await tx.done

  return removed
}
