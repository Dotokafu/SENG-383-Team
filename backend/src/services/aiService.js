function isMockMode() {
  if (process.env.AI_MODE === 'mock' || process.env.AI_MOCK_MODE === 'true') {
    return true;
  }
  return process.env.NODE_ENV === 'test' && process.env.AI_MODE !== 'live';
}

function formatMockSummary({ role, week, childName, counts = {} }) {
  const { events = 0, tasks = 0, completedTasks = 0, entries = 0 } = counts;
  const label = childName || 'your child';

  if (role === 'specialist') {
    return (
      `Specialist weekly summary for ${label} (week of ${week}): ` +
      `${events} scheduled event(s), ${completedTasks}/${tasks} task(s) completed, ` +
      `and ${entries} observation entry/entries recorded. ` +
      `This summary organizes logged activity without making decisions, diagnoses, or treatment recommendations.`
    );
  }

  return (
    `Parent weekly update for ${label} (week of ${week}): ` +
    `There were ${events} scheduled activity/activities, ${completedTasks} of ${tasks} task(s) finished, ` +
    `and ${entries} observation note(s) shared this week. ` +
    `This overview is informational only and does not provide medical advice, diagnoses, or treatment plans.`
  );
}

/**
 * Single AI gateway used by summaryService. Supports deterministic mock mode for
 * tests/CI and HTTP JSON integration in live mode.
 */
async function generateText({ systemPrompt, userPrompt, role, week, childName, counts }) {
  if (isMockMode()) {
    return formatMockSummary({ role, week, childName, counts });
  }

  const apiUrl = process.env.AI_API_URL;
  const apiKey = process.env.AI_API_KEY;
  if (!apiUrl || !apiKey) {
    throw new Error('AI service is not configured: AI_API_URL and AI_API_KEY are required');
  }

  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ systemPrompt, userPrompt }),
  });

  if (!response.ok) {
    throw new Error(`AI provider returned status ${response.status}`);
  }

  const data = await response.json();
  const text =
    data.text ||
    data.summary ||
    data.content ||
    (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content);

  if (typeof text !== 'string' || !text.trim()) {
    throw new Error('AI provider returned an empty response');
  }

  return text.trim();
}

module.exports = { generateText, isMockMode };
