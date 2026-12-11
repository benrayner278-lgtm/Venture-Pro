const Anthropic = require('@anthropic-ai/sdk');

const AI_BUSY = 'The AI is busy right now. Nothing was charged. Please try again in a few minutes.';

const statusOf = (error) => Number(error?.status || error?.statusCode || 0);

// Overloaded and other provider failures. These are tried once more.
const isServerFailure = (error) => {
  const status = statusOf(error);
  return status === 529 || (status >= 500 && status < 600);
};

// A dropped connection has no HTTP status. These are not retried.
const isNetworkError = (error) => {
  if (statusOf(error)) return false;
  const code = error?.code || error?.cause?.code || '';
  if (['ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_SOCKET'].includes(code)) return true;
  return /fetch failed|network|socket hang up|timed out|ECONNRESET|ETIMEDOUT/i.test(String(error?.message || ''));
};

const busyError = (cause) => Object.assign(new Error(AI_BUSY), { status: 503, expose: true, cause });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Runs one model call. A 529 or 5xx is tried once more after a short wait. A network error fails straight away.
const callModel = async (fn, { wait = 2000 } = {}) => {
  try {
    return await fn();
  } catch (error) {
    if (!isServerFailure(error)) {
      if (isNetworkError(error)) throw busyError(error);
      throw error;
    }
    await sleep(wait);
    try {
      return await fn();
    } catch (again) {
      if (isServerFailure(again) || isNetworkError(again)) throw busyError(again);
      throw again;
    }
  }
};

// Lazily create the Anthropic client so the server can boot without a key.
let client;
const getAnthropic = () => {
  if (!client) {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');
    const workspaceId = process.env.ANTHROPIC_WORKSPACE_ID;
    const raw = new Anthropic({
      apiKey: process.env.ANTHROPIC_API_KEY,
      ...(workspaceId ? { defaultHeaders: { 'anthropic-workspace-id': workspaceId } } : {}),
    });
    const create = raw.messages.create.bind(raw.messages);
    raw.messages.create = (...args) => callModel(() => create(...args));
    client = raw;
  }
  return client;
};

// Sends the busy message when this error is the provider being down. Returns true when it answered.
const respondAiError = (res, error, fallback) => {
  if (error?.expose) {
    res.status(error.status || 503).json({ error: error.message });
    return true;
  }
  if (isServerFailure(error) || isNetworkError(error)) {
    res.status(503).json({ error: AI_BUSY });
    return true;
  }
  if (fallback) res.status(500).json({ error: fallback });
  return false;
};

module.exports = { getAnthropic, callModel, AI_BUSY, isServerFailure, isNetworkError, respondAiError };
