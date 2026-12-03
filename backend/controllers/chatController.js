const prisma = require('../lib/prisma');
const { getAnthropic } = require('../lib/anthropic');
const { logUsage } = require('../lib/usageLog');
const { CREDIT_COST, grantPlanCredits, spendCredits, refundCredits } = require('../lib/credits');
const { textField, sendError } = require('../lib/inputs');

const CHAT_MESSAGE_LIMIT = 4000;
const CHAT_REPLY_LIMIT = 20000;

// Returns the project if it belongs to userId; otherwise sends 404/403 and returns null
const loadOwnedProject = async (projectId, userId, res) => {
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) {
    res.status(404).json({ error: 'Project not found' });
    return null;
  }
  if (project.userId !== userId) {
    res.status(403).json({ error: 'Forbidden' });
    return null;
  }
  return project;
};

// Process a chat message and get AI response
const processMessage = async (req, res) => {
  // Set when this message is paid for with credits, so a failed AI call can give them back.
  let creditsSpent = 0;
  try {
    const { projectId } = req.body || {};
    const message = textField(req.body?.message, 'Message', CHAT_MESSAGE_LIMIT, { required: true });
    if (projectId !== undefined && typeof projectId !== 'string') {
      return res.status(400).json({ error: 'projectId must be text' });
    }

    // If a project is given, it must belong to the caller
    if (projectId && !(await loadOwnedProject(projectId, req.userId, res))) return;

    // Every chatbot message uses credits. The plan's monthly credits are added on the 1st.
    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!user) return res.status(404).json({ error: 'User not found' });
    await grantPlanCredits(user);
    if (!(await spendCredits(req.userId, CREDIT_COST.chat))) {
      return res.status(429).json({
        error: 'You have no credits left. Buy more credits or upgrade your plan. Your plan adds its credits again on the 1st.',
      });
    }
    creditsSpent = CREDIT_COST.chat;

    const response = await getAnthropic().messages.create({
      model: 'claude-sonnet-5-5',
      max_tokens: 4096,
      messages: [
        {
          role: 'user',
          content: message,
        },
      ],
    });

    // Token counts for working out cost per message. The message text itself is not logged.
    logUsage('chat', response, req.userId);

    const aiMessage = response.content[0].type === 'text' ? response.content[0].text : '';

    res.json({ message: aiMessage });
  } catch (error) {
    console.error('Process message error:', error);
    if (creditsSpent) await refundCredits(req.userId, creditsSpent);
    sendError(res, error, 'Failed to process message');
  }
};

// Save a chat message
const saveMessage = async (req, res) => {
  try {
    const { projectId } = req.body || {};
    if (typeof projectId !== 'string' || !projectId) {
      return res.status(400).json({ error: 'projectId, userMessage, and aiResponse are required' });
    }
    const userMessage = textField(req.body?.userMessage, 'Message', CHAT_MESSAGE_LIMIT, { required: true });
    const aiResponse = textField(req.body?.aiResponse, 'Reply', CHAT_REPLY_LIMIT, { required: true });

    if (!(await loadOwnedProject(projectId, req.userId, res))) return;

    const message = await prisma.chatMessage.create({
      data: {
        projectId,
        userMessage,
        aiResponse,
      },
    });

    res.status(201).json(message);
  } catch (error) {
    console.error('Save message error:', error);
    sendError(res, error, 'Failed to save message');
  }
};

// Get all messages for a project
const getMessages = async (req, res) => {
  try {
    const { projectId } = req.params;

    if (!(await loadOwnedProject(projectId, req.userId, res))) return;

    const messages = await prisma.chatMessage.findMany({
      where: { projectId },
      orderBy: { createdAt: 'asc' },
    });

    res.json(messages);
  } catch (error) {
    console.error('Get messages error:', error);
    res.status(500).json({ error: 'Failed to fetch messages' });
  }
};

// Delete a message
const deleteMessage = async (req, res) => {
  try {
    const { messageId } = req.params;

    const message = await prisma.chatMessage.findUnique({
      where: { id: messageId },
      include: { project: { select: { userId: true } } },
    });

    if (!message) {
      return res.status(404).json({ error: 'Message not found' });
    }
    if (message.project.userId !== req.userId) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    await prisma.chatMessage.delete({
      where: { id: messageId },
    });

    res.json({ message: 'Message deleted successfully' });
  } catch (error) {
    console.error('Delete message error:', error);
    res.status(500).json({ error: 'Failed to delete message' });
  }
};

module.exports = { processMessage, saveMessage, getMessages, deleteMessage, loadOwnedProject };
