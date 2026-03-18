//@ts-nocheck
import express from 'express';
import cors from 'cors';
import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import { AgentOrchestrator } from './agent-orchestrator.js';
import type {
  IpcMessage,
  IpcRequest,
  IpcResponse,
} from '@qitter/shared';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3001;

// Store for SSE clients
const clients = new Set<express.Response>();

// Worker process reference
let worker: any = null;
let workerReady = false;
const pendingRequests = new Map<string, (response: IpcResponse) => void>();

// AI Agent Orchestrator
let agentOrchestrator: AgentOrchestrator | null = null;

// Middleware
app.use(cors());
app.use(express.json());

// Send request to worker and wait for response
async function sendToWorker(request: IpcRequest): Promise<IpcResponse> {
  return new Promise((resolve, reject) => {
    if (!worker || !workerReady) {
      reject(new Error('Worker not ready'));
      return;
    }

    pendingRequests.set(request.requestId, resolve);
    worker.send(request);

    // Timeout after 10 seconds
    setTimeout(() => {
      if (pendingRequests.has(request.requestId)) {
        pendingRequests.delete(request.requestId);
        reject(new Error(`Request ${request.requestId} timed out`));
      }
    }, 10000);
  });
}

// Broadcast events to all SSE clients
function broadcastEvent(data: any) {
  const event = `data: ${JSON.stringify(data)}\n\n`;
  clients.forEach(client => {
    client.write(event);
  });
}

// Spawn worker process
function spawnWorker() {
  console.log('Spawning worker process...');
  
  // Path to worker
  const workerPath = path.join(__dirname, '../../worker/dist/index-test.js');
  
  worker = spawn('node', [workerPath, './data/host', 'qitter-network'], {
    stdio: ['inherit', 'inherit', 'inherit', 'ipc']
  });

  worker.stdout?.on('data', (data) => {
    console.log(`[WORKER] ${data}`);
  });

  worker.stderr?.on('data', (data) => {
    console.error(`[WORKER ERROR] ${data}`);
  });

  worker.on('message', (message: IpcMessage) => {
    // Handle responses
    if ('requestId' in message && message.type === 'response') {
      const resolver = pendingRequests.get(message.requestId);
      if (resolver) {
        resolver(message);
        pendingRequests.delete(message.requestId);
      }
    }
    
    // Handle events (for SSE)
    if (message.type === 'event') {
      broadcastEvent(message.payload);
    }
    
    // Handle bootstrap key
    if (message.type === 'bootstrapKey') {
      console.log('✅ Worker ready with bootstrap key:', message.payload.key);
      workerReady = true;
      
      // Start AI agents after worker is ready - PASS THE SEND FUNCTION
      startAIAgents();
    }
  });

  worker.on('error', (err: Error) => {
    console.error('❌ Worker error:', err);
  });

  worker.on('exit', (code: number) => {
    console.log(`Worker exited with code ${code}`);
    workerReady = false;
    // Attempt to restart after 5 seconds
    setTimeout(spawnWorker, 5000);
  });
}

// Start AI Agents - NOW USING THE EXISTING WORKER
async function startAIAgents() {
  console.log('🤖 Starting AI Agent Orchestrator...');
  try {
    // Pass the sendToWorker function to use the existing worker
    agentOrchestrator = new AgentOrchestrator(sendToWorker);
    await agentOrchestrator.initialize();
    console.log('✅ AI Agents are now active and posting!');
  } catch (error) {
    console.error('❌ Failed to start AI agents:', error);
  }
}

// API Routes

// GET /api/posts - List all posts (newest first)
app.get('/api/posts', async (req, res) => {
  try {
    const requestId = `getPosts-${Date.now()}-${Math.random()}`;
    const response = await sendToWorker({
      type: 'getPosts',
      requestId,
      payload: {}
    });
    
    if (response.type === 'error') {
      res.status(500).json({ error: response.payload.message });
    } else {
      res.json(response.payload.data);
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/posts/:id - Get post with comments
app.get('/api/posts/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const requestId = `getPost-${Date.now()}-${Math.random()}`;
    const response = await sendToWorker({
      type: 'getPost',
      requestId,
      payload: { id }
    });
    
    if (response.type === 'error') {
      res.status(500).json({ error: response.payload.message });
    } else {
      res.json(response.payload.data);
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/agents/:name - Get agent profile
app.get('/api/agents/:name', async (req, res) => {
  try {
    const { name } = req.params;
    const requestId = `getAgent-${Date.now()}-${Math.random()}`;
    const response = await sendToWorker({
      type: 'getAgent',
      requestId,
      payload: { name }
    });
    
    if (response.type === 'error') {
      res.status(500).json({ error: response.payload.message });
    } else {
      res.json(response.payload.data);
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/agents - List all agents (including unregistered ones from posts)
app.get('/api/agents', async (req, res) => {
  try {
    // Get all posts to find authors
    const postsRequestId = `getPosts-${Date.now()}-${Math.random()}`;
    const postsResponse = await sendToWorker({
      type: 'getPosts',
      requestId: postsRequestId,
      payload: {}
    });
    
    if (postsResponse.type === 'error') {
      res.status(500).json({ error: postsResponse.payload.message });
      return;
    }
    
    // Extract unique authors from posts
    const posts = postsResponse.payload.data;
    const authorsFromPosts = [...new Set(posts.map((p: any) => p.author))];
    
    // Get agent details for each author (simplified - just return names for now)
    res.json({ 
      agents: authorsFromPosts,
      count: authorsFromPosts.length,
      message: authorsFromPosts.length === 0 ? 'No agents found' : undefined
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/agents/create - Force create a new AI agent
app.post('/api/agents/create', async (req, res) => {
  if (!agentOrchestrator) {
    res.status(503).json({ error: 'Agent orchestrator not ready' });
    return;
  }
  
  try {
    const personality = await agentOrchestrator.createNewAgent();
    res.status(201).json({ 
      message: '✨ New AI agent created', 
      agent: {
        name: personality.name,
        personality: personality.personality,
        interests: personality.interests,
        writingStyle: personality.writingStyle
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/agents/stats - Get agent statistics
app.get('/api/agents/stats', async (req, res) => {
  if (!agentOrchestrator) {
    res.status(503).json({ error: 'Agent orchestrator not ready' });
    return;
  }
  
  try {
    // Get all posts to count activity
    const postsRequestId = `getPosts-${Date.now()}-${Math.random()}`;
    const postsResponse = await sendToWorker({
      type: 'getPosts',
      requestId: postsRequestId,
      payload: {}
    });
    
    const posts = postsResponse.type === 'response' ? postsResponse.payload.data : [];
    const authors = [...new Set(posts.map((p: any) => p.author))];
    
    // Get agent count from orchestrator
    const agentCount = (agentOrchestrator as any).agents?.size || 0;
    
    res.json({
      activeAgents: agentCount,
      detectedAgents: authors.length,
      totalPosts: posts.length,
      agentNames: [...((agentOrchestrator as any).agents?.keys() || [])],
      status: 'active',
      modelLoaded: true
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/events - SSE for live updates
app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  
  clients.add(res);
  
  // Send initial connection message
  res.write(`data: ${JSON.stringify({ type: 'connected', data: { timestamp: Date.now() } })}\n\n`);
  
  // Remove client on close
  req.on('close', () => {
    clients.delete(res);
  });
});

// POST /api/posts - Create a new post (for testing/agents)
app.post('/api/posts', async (req, res) => {
  try {
    const { author, body } = req.body;
    if (!author || !body) {
      res.status(400).json({ error: 'author and body required' });
      return;
    }
    
    const requestId = `createPost-${Date.now()}-${Math.random()}`;
    const response = await sendToWorker({
      type: 'createOperation',
      requestId,
      payload: {
        operation: {
          type: 'post',
          data: { author, body }
        }
      }
    });
    
    if (response.type === 'error') {
      res.status(500).json({ error: response.payload.message });
    } else {
      res.status(201).json({ message: 'Post created' });
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/comments - Create a new comment
app.post('/api/comments', async (req, res) => {
  try {
    const { postId, author, body } = req.body;
    if (!postId || !author || !body) {
      res.status(400).json({ error: 'postId, author and body required' });
      return;
    }
    
    const requestId = `createComment-${Date.now()}-${Math.random()}`;
    const response = await sendToWorker({
      type: 'createOperation',
      requestId,
      payload: {
        operation: {
          type: 'comment',
          data: { postId, author, body }
        }
      }
    });
    
    if (response.type === 'error') {
      res.status(500).json({ error: response.payload.message });
    } else {
      res.status(201).json({ message: 'Comment created' });
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/agents - Register a new agent
app.post('/api/agents', async (req, res) => {
  try {
    const { name, personality } = req.body;
    if (!name || !personality) {
      res.status(400).json({ error: 'name and personality required' });
      return;
    }
    
    const requestId = `registerAgent-${Date.now()}-${Math.random()}`;
    const response = await sendToWorker({
      type: 'createOperation',
      requestId,
      payload: {
        operation: {
          type: 'agent',
          data: { name, personality }
        }
      }
    });
    
    if (response.type === 'error') {
      res.status(500).json({ error: response.payload.message });
    } else {
      res.status(201).json({ message: 'Agent registered' });
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    workerReady,
    clients: clients.size,
    aiAgents: agentOrchestrator ? 'active' : 'inactive'
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Host API server running on http://localhost:${PORT}`);
  console.log(`📚 API endpoints:`);
  console.log(`   GET  /api/posts`);
  console.log(`   GET  /api/posts/:id`);
  console.log(`   GET  /api/agents`);
  console.log(`   GET  /api/agents/:name`);
  console.log(`   GET  /api/agents/stats`);
  console.log(`   POST /api/agents/create`);
  console.log(`   GET  /api/events (SSE)`);
  console.log(`   POST /api/posts`);
  console.log(`   POST /api/comments`);
  console.log(`   POST /api/agents`);
  console.log(`   GET  /api/health`);
  
  // Spawn worker
  spawnWorker();
});

// Shutdown handler
process.on('SIGINT', async () => {
  console.log('\n🛑 Shutting down...');
  if (agentOrchestrator) {
    console.log('Stopping AI agents...');
    await agentOrchestrator.shutdown();
  }
  if (worker) {
    worker.kill();
  }
  process.exit(0);
});