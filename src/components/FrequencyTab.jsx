import { useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

const SECTION_FILTERS = [
  { value: 'all', label: 'All sections' },
  { value: 'MCQ', label: 'MCQ' },
  { value: 'Structured', label: 'Structured' },
]

function priorityFor(paperCount, totalPapers) {
  if (totalPapers <= 0 || paperCount <= 0) return 'Low'
  const ratio = paperCount / totalPapers
  if (ratio > 0.5) return 'High'
  if (ratio >= 0.25) return 'Medium'
  return 'Low'
}

function paperKey(question) {
  return question.paperId || question.paperName || 'unknown'
}

function FrequencyTab({ questions, onTopicClick }) {
  const [section, setSection] = useState('all')

  const { rows, totalPapers } = useMemo(() => {
    const filtered =
      section === 'all'
        ? questions
        : questions.filter(
            (question) =>
              String(question.section ?? '').toLowerCase() === section.toLowerCase(),
          )

    const allPapers = new Set(filtered.map(paperKey))

    const counts = new Map()
    for (const question of filtered) {
      const seenInQuestion = new Set()
      for (const raw of question.topics ?? []) {
        const clean = String(raw ?? '').trim()
        if (!clean) continue
        const key = clean.toLowerCase()
        if (seenInQuestion.has(key)) continue
        seenInQuestion.add(key)
        const entry = counts.get(key) ?? {
          topic: clean,
          count: 0,
          papers: new Set(),
        }
        entry.count += 1
        entry.papers.add(paperKey(question))
        counts.set(key, entry)
      }
    }

    const list = [...counts.values()]
      .map((entry) => ({
        topic: entry.topic,
        count: entry.count,
        paperCount: entry.papers.size,
        priority: priorityFor(entry.papers.size, allPapers.size),
      }))
      .sort((a, b) => b.count - a.count || b.paperCount - a.paperCount)

    return { rows: list, totalPapers: allPapers.size }
  }, [questions, section])

  const maxCount = rows.length > 0 ? rows[0].count : 0
  const chartHeight = Math.max(220, rows.length * 36 + 40)
  const priorityClass = (priority) => `priority priority-${priority.toLowerCase()}`

  return (
    <div className="stack">
      <div className="glass panel">
        <div className="result-meta">
          <h2>Topic frequency</h2>
          <label className="field inline-field">
            <span className="small muted">Section</span>
            <select
              className="select"
              value={section}
              onChange={(event) => setSection(event.target.value)}
              aria-label="Filter by section"
            >
              {SECTION_FILTERS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="muted small">
          Counts are calculated from saved questions. Click a topic to search questions
          for it.
        </p>
      </div>

      {rows.length === 0 ? (
        <div className="glass empty">
          <p className="muted">
            No topics yet{section === 'all' ? '' : ` for ${section} questions`}. Upload a
            paper in Resources.
          </p>
        </div>
      ) : (
        <>
          <div className="glass panel">
            <h2>Questions per topic</h2>
            <div style={{ width: '100%', height: chartHeight }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={rows}
                  layout="vertical"
                  margin={{ top: 8, right: 24, bottom: 8, left: 16 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    domain={[0, Math.max(1, maxCount)]}
                    tick={{ fill: '#8b8ea6', fontSize: 12 }}
                  />
                  <YAxis
                    type="category"
                    dataKey="topic"
                    width={150}
                    tick={{ fill: '#c7c9d9', fontSize: 12 }}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(168, 85, 247, 0.12)' }}
                    contentStyle={{
                      background: '#14141f',
                      border: '1px solid rgba(255,255,255,0.15)',
                      borderRadius: 10,
                      color: '#f3f1ff',
                    }}
                    formatter={(value) => [`${value} question${value === 1 ? '' : 's'}`, 'Count']}
                  />
                  <Bar
                    dataKey="count"
                    radius={[0, 6, 6, 0]}
                    onClick={(entry) => {
                      if (entry?.topic) onTopicClick?.(entry.topic)
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    {rows.map((row) => (
                      <Cell
                        key={row.topic}
                        fill={
                          row.priority === 'High'
                            ? '#a855f7'
                            : row.priority === 'Medium'
                              ? '#2dd4bf'
                              : '#64748b'
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="glass panel">
            <h2>Topic details</h2>
            <ul className="list">
              {rows.map((row) => (
                <li key={row.topic} className="list-row">
                  <button
                    type="button"
                    className="topic-link"
                    onClick={() => onTopicClick?.(row.topic)}
                  >
                    <span className="list-title">{row.topic}</span>
                    <span className="muted small">
                      {row.count} question{row.count === 1 ? '' : 's'} &middot; appeared in{' '}
                      {row.paperCount} of {totalPapers} paper
                      {totalPapers === 1 ? '' : 's'}
                    </span>
                  </button>
                  <div className="row-actions">
                    <span className={priorityClass(row.priority)}>{row.priority}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  )
}

export default FrequencyTab
