export const EXTRACT_TOPICS_PROMPT = `You are given university course lecture notes (PDF, images, text or Word file).
Extract the topics covered and return ONLY a valid JSON array of objects with fields:
topic (short standard textbook-style topic name, e.g. "Thermodynamics", "Recursion"),
subtopics (array of short standard subtopic names covered under that topic).
Use short, standard textbook-style topic names that a university syllabus would use.
Keep topic names consistent across similar concepts. Do not include explanations or marks.
No markdown fences, no extra text.`

export const EXTRACT_QUESTIONS_PROMPT = (allowedTopics = []) => {
  const topicRule =
    allowedTopics.length > 0
      ? `\nExtract EVERY question and sub-question from the paper, regardless of topic. Never skip a question because it does not match the topic list. The topic list is ONLY for labelling: for each question choose the best matching topics from this list: ${allowedTopics.join(', ')}. If a question matches none of them, use a short textbook-style topic name of your own, or 'Other'.`
      : ''

  return `You are given a university exam paper (PDF, images, text or Word file).
Extract EVERY question and sub-question from the paper and return ONLY valid JSON array of objects with fields:
question_no (e.g. "3(b)"), text (full question text),
topics (array of short topic names), marks (number or null),
section ("MCQ" | "Structured" | "Essay"),
page (page number in the PDF where the question starts; if the upload is images, the image number 1, 2, 3...; for plain text or Word files use null),
has_figure (true/false).
Copy the FULL question text, never shorten or use "...".
Write all math in plain text. Do NOT use LaTeX or backslashes. Use alpha, theta, pi or the symbols α, θ, π; fractions as a/b; powers as x^2; roots as sqrt(x).
Do not skip any question or sub-question. It is better to include too many than to miss one.${topicRule}
No explanation, no markdown fences.`
}
