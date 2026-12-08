const prisma = require('../lib/prisma');
const { textField, sendError } = require('../lib/inputs');

const PROJECT_NAME_LIMIT = 120;
const PROJECT_TEXT_LIMIT = 4000;
const PROJECT_JSON_LIMIT = 500000;

// Get all projects for a user
const getProjects = async (req, res) => {
  try {
    const userId = req.userId;

    const projects = await prisma.project.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });

    res.json(projects);
  } catch (error) {
    console.error('Get projects error:', error);
    res.status(500).json({ error: 'Failed to fetch projects' });
  }
};

// Get single project
const getProject = async (req, res) => {
  try {
    const { projectId } = req.params;
    const userId = req.userId;

    if (!projectId) {
      return res.status(400).json({ error: 'Project ID is required' });
    }

    const project = await prisma.project.findUnique({
      where: { id: projectId },
    });

    // Verify project belongs to user
    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }
    if (project.userId !== userId) {
      return res.status(404).json({ error: 'Project not found' });
    }

    res.json(project);
  } catch (error) {
    console.error('Get project error:', error);
    res.status(500).json({ error: 'Failed to fetch project' });
  }
};

// Create new project
const createProject = async (req, res) => {
  try {
    const userId = req.userId;
    const businessName = textField(req.body?.businessName, 'Business name', PROJECT_NAME_LIMIT);
    const niche = textField(req.body?.niche, 'Niche', PROJECT_NAME_LIMIT);
    const targetAudience = textField(req.body?.targetAudience, 'Target audience', PROJECT_TEXT_LIMIT);
    const description = textField(req.body?.description, 'Description', PROJECT_TEXT_LIMIT);

    // Verify user exists
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const project = await prisma.project.create({
      data: {
        userId,
        businessName: businessName || 'Untitled Project',
        niche,
        targetAudience,
        description,
        status: 'draft',
      },
    });

    res.status(201).json(project);
  } catch (error) {
    console.error('Create project error:', error);
    sendError(res, error, 'Failed to create project');
  }
};

// Update project
const updateProject = async (req, res) => {
  try {
    const { projectId } = req.params;
    const userId = req.userId;
    const { websiteContent, emailTemplates, legalDocs } = req.body || {};
    const businessName = req.body?.businessName === undefined ? undefined : textField(req.body.businessName, 'Business name', PROJECT_NAME_LIMIT);
    const niche = req.body?.niche === undefined ? undefined : textField(req.body.niche, 'Niche', PROJECT_NAME_LIMIT);
    const targetAudience = req.body?.targetAudience === undefined ? undefined : textField(req.body.targetAudience, 'Target audience', PROJECT_TEXT_LIMIT);
    const description = req.body?.description === undefined ? undefined : textField(req.body.description, 'Description', PROJECT_TEXT_LIMIT);
    const status = req.body?.status;
    if (status !== undefined && (typeof status !== 'string' || status.length > 40)) {
      return res.status(400).json({ error: 'Status must be a short word' });
    }
    // Saved pages and emails are stored as JSON. Anything very large is refused rather than stored.
    for (const [label, value] of [['Website content', websiteContent], ['Email templates', emailTemplates], ['Legal documents', legalDocs]]) {
      if (value !== undefined && JSON.stringify(value).length > PROJECT_JSON_LIMIT) {
        return res.status(400).json({ error: `${label} is too large to save` });
      }
    }

    if (!projectId) {
      return res.status(400).json({ error: 'Project ID is required' });
    }

    // Verify project belongs to user
    const project = await prisma.project.findUnique({
      where: { id: projectId },
    });

    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }
    if (project.userId !== userId) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const updatedProject = await prisma.project.update({
      where: { id: projectId },
      data: {
        ...(businessName !== undefined && { businessName }),
        ...(niche !== undefined && { niche }),
        ...(targetAudience !== undefined && { targetAudience }),
        ...(description !== undefined && { description }),
        ...(websiteContent !== undefined && { websiteContent }),
        ...(emailTemplates !== undefined && { emailTemplates }),
        ...(legalDocs !== undefined && { legalDocs }),
        ...(status !== undefined && { status }),
      },
    });

    res.json(updatedProject);
  } catch (error) {
    console.error('Update project error:', error);
    sendError(res, error, 'Failed to update project');
  }
};

// Delete project
const deleteProject = async (req, res) => {
  try {
    const { projectId } = req.params;
    const userId = req.userId;

    if (!projectId) {
      return res.status(400).json({ error: 'Project ID is required' });
    }

    // Verify project belongs to user
    const project = await prisma.project.findUnique({
      where: { id: projectId },
    });

    if (!project) {
      return res.status(404).json({ error: 'Project not found' });
    }
    if (project.userId !== userId) {
      return res.status(404).json({ error: 'Project not found' });
    }

    await prisma.project.delete({
      where: { id: projectId },
    });

    res.json({ message: 'Project deleted successfully' });
  } catch (error) {
    console.error('Delete project error:', error);
    res.status(500).json({ error: 'Failed to delete project' });
  }
};

module.exports = { getProjects, getProject, createProject, updateProject, deleteProject };
