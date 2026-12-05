const fs = require('node:fs/promises');
const path = require('node:path');

const PROJECT_DIR = __dirname;
const API_MODEL = 'gpt-5.6-luna';
const RUNNING_ON_VERCEL = Boolean(process.env.VERCEL);

const REAL_FACTS = {
  general: {
    label: 'general bullying or harassment',
    text: 'The California Department of Education says bullying can be physical, verbal, psychological, sexual, or online.',
  },
  urgent: {
    label: 'a possible threat or immediate safety problem',
    text: 'If someone may be hurt soon, moving to safety and telling a trusted adult right away is safer than confronting the person.',
  },
  physical: {
    label: 'physical harm or injury',
    text: 'The California Department of Education lists hitting, kicking, pushing, and other physical acts as examples of bullying.',
  },
  identity: {
    label: 'harassment about identity or a protected trait',
    text: 'California school complaint procedures can cover bullying or harassment tied to traits such as race, religion, nationality, disability, gender, or sexual orientation.',
  },
  online: {
    label: 'online or message-based harm',
    text: 'California requires local school agencies to have procedures for preventing bullying, including cyberbullying.',
  },
  repeated: {
    label: 'a repeated pattern',
    text: 'The California Department of Education says bullying can hurt a student’s ability to learn, so repeated behavior deserves adult attention.',
  },
};

const FALLBACK_ANSWERS = {
  general: [
    'Your report describes a problem that deserves a calm adult check. Write down what happened, when it happened, and who saw it, then show it to a teacher or counselor. Real fact: the California Department of Education says bullying can be physical, verbal, psychological, sexual, or online. You do not have to solve it alone.',
    'Start by telling a trusted adult the exact words or actions you noticed. Stay near supportive people and avoid arguing with the other person. Real fact: schools use bullying-prevention steps for more than physical harm, including hurtful words and online behavior. An adult can help decide the next safe step.',
  ],
  urgent: [
    'This report may involve a safety risk. Move away from the person, do not confront them, and tell a trusted adult now; call 911 if someone may be hurt right away. Real fact: an adult should make the final safety decision, not the AI. Save any message or detail only if it is safe to do so.',
    'Because your report mentions a possible threat, get a teacher, counselor, parent, or other trusted adult involved immediately. Go to a safer place and do not try to investigate or punish anyone yourself. Real fact: immediate danger is a reason to use emergency help, not to wait for an online answer.',
  ],
  physical: [
    'Your report mentions possible physical harm. Get to a safe adult, tell them what happened, and ask for help staying away from the person. Real fact: California education guidance includes hitting, kicking, and pushing as examples of physical bullying. If anyone is injured or danger is happening now, call 911 or tell an adult immediately.',
    'Focus first on safety and support: stay with a trusted person, write down the facts, and report the incident to a teacher or counselor. Real fact: physical bullying is only one type of bullying, but it still needs an adult response. Do not retaliate or meet the person alone.',
  ],
  identity: [
    'Your report may involve harassment about identity, culture, or religion. Show the exact words or actions to a trusted adult and ask what school complaint process is available. Real fact: California procedures can cover bullying or harassment connected to traits such as race, religion, nationality, disability, gender, or sexual orientation. You deserve respectful treatment.',
    'Tell a teacher, counselor, parent, or administrator what was said and how it affected you. Keep the report focused on the behavior, and do not repeat hateful words more than needed. Real fact: schools can have special complaint steps when harassment is tied to a protected trait. An adult can help you use the right step.',
  ],
  online: [
    'For online harm, do not reply or forward the message. Save the message or link if it is safe, block or report the account, and show it to a trusted adult. Real fact: California requires local school agencies to have procedures for preventing bullying, including cyberbullying. If there is a threat, get adult help right away.',
    'Your safest next step is to keep evidence private, stop the conversation, and ask a trusted adult to help report it. Real fact: cyberbullying is bullying that happens through the internet or technology, and California schools must have prevention procedures. Do not share the post with more students.',
  ],
  repeated: [
    'Because this keeps happening, tell a trusted adult and include dates, places, words, and witnesses if you know them. Ask what support can help you feel safe tomorrow. Real fact: the California Department of Education says bullying can hurt a student’s ability to learn. You are allowed to ask for help even if each event seems small.',
    'A repeated pattern is worth reporting, even if someone calls each event a joke. Keep a short record and show it to a teacher, counselor, or parent; do not face the person alone. Real fact: California school safety guidance says bullying prevention includes verbal, psychological, physical, sexual, and online behavior.',
  ],
};

let cachedKey = '';
let cachedExpiresAt = 0;

function createError(code, message, fix) {
  const error = new Error(message);
  error.code = code;
  error.fix = fix;
  return error;
}

function parseDotEnv(text) {
  return Object.fromEntries(
    text
      .split(/\r?\n/)
      .map((line) => line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/))
      .filter(Boolean)
      .map((match) => [
        match[1],
        match[2].replace(/^['"]|['"]$/g, ''),
      ]),
  );
}

async function readLocalEnv() {
  try {
    const envText = await fs.readFile(path.join(PROJECT_DIR, '.env'), 'utf8');
    return parseDotEnv(envText);
  } catch (error) {
    if (error.code === 'ENOENT') {
      return {};
    }
    throw createError(
      'ENV_READ_FAILED',
      'The project could not read its local environment file.',
      'Check that .env exists in the project folder and restart the server.',
    );
  }
}

function isPlaceholder(value) {
  return !value || value === 'paste-here' || value === 'paste-your-key-here';
}

function getExpiresAtMs(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value < 100000000000 ? value * 1000 : value;
  }

  const parsed = Date.parse(String(value || ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

function clearCachedKey() {
  cachedKey = '';
  cachedExpiresAt = 0;
}

function normalizeAnswer(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function cleanPreviousAnswers(previousAnswers) {
  return Array.isArray(previousAnswers)
    ? previousAnswers
      .filter((answer) => typeof answer === 'string')
      .map((answer) => answer.trim().slice(0, 700))
      .filter(Boolean)
      .slice(-6)
    : [];
}

function detectProblemProfile({ report = '', followUp = '' } = {}) {
  const text = `${report} ${followUp}`.toLowerCase();
  if (/(gun|knife|weapon|bomb|shoot|kill|attack|stab|threat|threaten|die|suicide|self[- ]?harm|hurt myself|hurt someone|going to hurt)/i.test(text)) {
    return { key: 'urgent', ...REAL_FACTS.urgent };
  }
  if (/(hit|hitting|kick|kicking|push|pushing|shov|punch|punched|fight|fought|injur|bruis|bleed|touch me|physical)/i.test(text)) {
    return { key: 'physical', ...REAL_FACTS.physical };
  }
  if (/(race|racist|relig|nationality|country|ethnic|ethnicity|culture|disab|gay|lesbian|trans|gender|sexual orientation|slur|accent)/i.test(text)) {
    return { key: 'identity', ...REAL_FACTS.identity };
  }
  if (/(online|internet|text|message|group chat|social media|snap|discord|tiktok|post|comment|dm|account|cyber)/i.test(text)) {
    return { key: 'online', ...REAL_FACTS.online };
  }
  if (/(every day|everyday|again|repeated|keeps|keep doing|always|multiple times|weeks|months|ongoing|constantly)/i.test(text)) {
    return { key: 'repeated', ...REAL_FACTS.repeated };
  }
  return { key: 'general', ...REAL_FACTS.general };
}

function chooseFallbackAnswer(details, profile) {
  const previous = new Set(cleanPreviousAnswers(details.previousAnswers).map(normalizeAnswer));
  const choices = FALLBACK_ANSWERS[profile.key] || FALLBACK_ANSWERS.general;
  return choices.find((answer) => !previous.has(normalizeAnswer(answer))) || `${choices[0]} Please ask a trusted adult to help you choose what to do next.`;
}

async function requestFreshKey(keygenUrl, keygenToken) {
  const lookupUrl = `${keygenUrl.replace(/\/+$/, '')}/api/lookup-key`;
  let response;
  try {
    response = await fetch(lookupUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${keygenToken}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
  } catch (error) {
    throw createError(
      'KEYGEN_NETWORK_ERROR',
      'MindDo could not provide an AI key right now.',
      'Check your MindDo URL, token, and internet connection, then try again.',
    );
  }

  const responseText = await response.text();
  let payload;
  try {
    payload = JSON.parse(responseText);
  } catch (error) {
    throw createError(
      'KEYGEN_RESPONSE_INVALID',
      'MindDo returned an invalid AI-key response.',
      'Ask MindDo for a JSON response containing apiKey and expiresAt.',
    );
  }

  if (!response.ok) {
    throw createError(
      'KEYGEN_ERROR',
      'MindDo rejected the AI-key request.',
      'Check that KEYGEN_URL points to MindDo and that KEYGEN_TOKEN is current.',
    );
  }

  const apiKey = typeof payload.apiKey === 'string' ? payload.apiKey.trim() : '';
  const expiresAt = getExpiresAtMs(payload.expiresAt);
  if (!apiKey || !expiresAt) {
    throw createError(
      'KEYGEN_RESPONSE_INVALID',
      'MindDo returned an incomplete AI-key response.',
      'Ask MindDo for JSON containing a non-empty apiKey and a valid expiresAt.',
    );
  }

  if (expiresAt <= Date.now()) {
    throw createError(
      'KEYGEN_KEY_EXPIRED',
      'MindDo returned an AI key that is already expired.',
      'Check the MindDo key service and try again.',
    );
  }

  cachedKey = apiKey;
  cachedExpiresAt = expiresAt;
  return cachedKey;
}

async function getKey(forceRefresh = false) {
  if (!forceRefresh && cachedKey && cachedExpiresAt > Date.now()) {
    return cachedKey;
  }

  if (cachedKey && cachedExpiresAt <= Date.now()) {
    clearCachedKey();
  }

  const localEnv = RUNNING_ON_VERCEL ? {} : await readLocalEnv();
  const keygenUrl = String(process.env.KEYGEN_URL || localEnv.KEYGEN_URL || '').trim();
  const keygenToken = String(process.env.KEYGEN_TOKEN || localEnv.KEYGEN_TOKEN || '').trim();

  if (isPlaceholder(keygenUrl) || isPlaceholder(keygenToken)) {
    throw createError(
      'KEYGEN_CONFIG_MISSING',
      'The MindDo AI-key settings are not filled in yet.',
      'Put your MindDo URL in KEYGEN_URL and your token in KEYGEN_TOKEN in .env, then restart the server.',
    );
  }

  return requestFreshKey(keygenUrl, keygenToken);
}

async function readBrief() {
  return fs.readFile(path.join(PROJECT_DIR, 'BRIEF.md'), 'utf8');
}

function buildUserMessage({ report, firstName, grade, teacherName, roomNumber, followUp, stage, previousAnswers }) {
  const stageInstruction = stage === 'questions'
    ? 'This is the first turn. Ask no more than two short questions that help understand urgency. Do not accuse anyone.'
    : 'This is the final guidance turn. Use the answers to give about four short sentences explaining the safest next step.';
  const profile = detectProblemProfile({ report, followUp });
  const safePreviousAnswers = cleanPreviousAnswers(previousAnswers);
  const previousBlock = safePreviousAnswers.length
    ? `Earlier answers from this session (examples only; do not copy them):\n${safePreviousAnswers.map((answer, index) => `${index + 1}. ${answer}`).join('\n')}`
    : 'There are no earlier answers in this session.';

  return [
    stageInstruction,
    `Problem focus to review: ${profile.label}. This is a clue, not a final judgment.`,
    `Use this real fact in simple words if it fits: ${profile.text}`,
    'Give a new answer for this report. Do not repeat the wording, order, or main advice from the earlier answers.',
    previousBlock,
    `Report: ${report}`,
    `Person first name (optional): ${firstName || 'not provided'}`,
    `Grade (optional): ${grade || 'not provided'}`,
    `Teacher name (optional): ${teacherName || 'not provided'}`,
    `School room number (optional): ${roomNumber || 'not provided'}`,
    `User follow-up (optional): ${followUp || 'not provided'}`,
  ].join('\n');
}

async function callOpenAI(apiKey, details, brief) {
  try {
    return await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: API_MODEL,
        instructions: `${brief}\n\nAdditional safety rules for Bully Report:\n- You are a helper, not a judge. Never say a person is guilty and never promise that a report is harmless.\n- Treat uncertainty as a reason for adult review. Recommend a trusted adult, counselor, administrator, or school safety team.\n- If there is immediate danger, a weapon, a planned attack, an injury, or a person may hurt themselves or someone else, tell the user to move to safety and call 911 or local emergency services. Do not tell them to confront anyone.\n- Use calm, kind language. Do not shame, insult, threaten, or repeat hateful content more than needed.\n- Never ask for a full name, home address, phone number, password, photo, or exact home location. A first name, grade, and optional school room number are enough.\n- Use the supplied real fact carefully. Do not invent laws, legal conclusions, or facts. Say that school policy and local law may vary and that a trusted adult should help.\n- Keep responses at about a 5th–9th grade reading level, short, and specific to this report.`,
        input: buildUserMessage(details),
        max_output_tokens: 300,
      }),
    });
  } catch (error) {
    throw createError(
      'NETWORK_ERROR',
      'The AI could not be reached right now.',
      'Check your internet connection and try again.',
    );
  }
}

async function askOpenAI(details) {
  const brief = await readBrief();
  const safeDetails = {
    ...details,
    previousAnswers: cleanPreviousAnswers(details.previousAnswers),
  };
  let apiKey = await getKey();
  let response = await callOpenAI(apiKey, safeDetails, brief);

  if (response.status === 401 || response.status === 403) {
    clearCachedKey();
    apiKey = await getKey(true);
    response = await callOpenAI(apiKey, safeDetails, brief);
  }

  if (!response.ok) {
    throw createError(
      'AI_ERROR',
      'The AI could not answer right now.',
      'Check OpenAI access and the MindDo key settings, then try again.',
    );
  }

  let data;
  try {
    data = await response.json();
  } catch (error) {
    throw createError(
      'AI_RESPONSE_INVALID',
      'The AI returned an invalid response.',
      'Try again later and check the OpenAI response service.',
    );
  }

  let text = typeof data.output_text === 'string'
    ? data.output_text.trim()
    : (data.output || [])
      .flatMap((item) => item.content || [])
      .map((item) => item.text || '')
      .join(' ')
      .trim();

  if (!text) {
    throw createError(
      'EMPTY_RESPONSE',
      'The AI returned no answer.',
      'Try again later and check the OpenAI response service.',
    );
  }

  const profile = detectProblemProfile(safeDetails);
  const previousAnswers = safeDetails.previousAnswers.map(normalizeAnswer);
  if (previousAnswers.includes(normalizeAnswer(text))) {
    text = chooseFallbackAnswer(safeDetails, profile);
  }

  return { text, model: '5.6 Luna', focus: profile.key };
}

module.exports = {
  askOpenAI,
  getKey,
  detectProblemProfile,
  normalizeAnswer,
  chooseFallbackAnswer,
};
