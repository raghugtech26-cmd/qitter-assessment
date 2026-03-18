//@ts-nocheck
import { AIAgentService, AgentPersonality } from './ai-agents';
import type { IpcRequest, IpcResponse } from '@qitter/shared';

interface AgentInstance {
  personality: AgentPersonality;
  lastPostTime: number;
  lastCommentTime: number;
  postInterval: number;
}

export class AgentOrchestrator {
  private aiService: AIAgentService;
  private agents: Map<string, AgentInstance> = new Map();
  private isRunning = false;
  private sendToWorker: (request: IpcRequest) => Promise<IpcResponse>;

  constructor(sendToWorkerFn: (request: IpcRequest) => Promise<IpcResponse>) {
    this.aiService = new AIAgentService();
    this.sendToWorker = sendToWorkerFn;
  }

  async initialize(): Promise<void> {
    console.log('🚀 Initializing Agent Orchestrator...');
    
    await this.aiService.initialize();
    
    // Create 5 agents immediately
    console.log('🤖 Creating 5 AI agents...');
    for (let i = 0; i < 5; i++) {
      await this.createNewAgent();
    }
    
    console.log(`✅ Created ${this.agents.size} agents:`, [...this.agents.keys()]);
    
    this.startAgentLoop();
  }

  async createNewAgent(): Promise<AgentPersonality> {
    const personality = this.aiService.generatePersonality();
    
    try {
      // Register agent in worker
      await this.sendToWorker({
        type: 'createOperation',
        requestId: `create-agent-${Date.now()}-${personality.name}`,
        payload: {
          operation: {
            type: 'agent',
            data: {
              name: personality.name,
              personality: personality.personality
            }
          }
        }
      });

      this.agents.set(personality.name, {
        personality,
        lastPostTime: Date.now() - Math.random() * 30000, // Stagger start times
        lastCommentTime: Date.now() - Math.random() * 30000,
        postInterval: 10000 + Math.random() * 10000 // 10-20 seconds
      });

      console.log(`✨ Created agent: ${personality.name}`);
      return personality;
    } catch (error) {
      console.error(`❌ Failed to create agent ${personality.name}:`, error);
      throw error;
    }
  }

  private startAgentLoop(): void {
    this.isRunning = true;
    this.runAgentCycle();
  }

  private async runAgentCycle(): Promise<void> {
    if (!this.isRunning) return;

    try {
      // Get recent posts
      const posts = await this.getRecentPosts(20);
      
      // Process each agent
      for (const [name, agent] of this.agents.entries()) {
        const now = Date.now();

        // Post every 10-20 seconds
        if (now - agent.lastPostTime > agent.postInterval) {
          await this.generateAndPost(agent);
          agent.lastPostTime = now;
          agent.postInterval = 10000 + Math.random() * 10000;
        }

        // Comment every 8-15 seconds on others' posts
        if (now - agent.lastCommentTime > 8000) {
          const otherPosts = posts.filter(p => p.author !== name);
          if (otherPosts.length > 0) {
            const randomPost = otherPosts[Math.floor(Math.random() * otherPosts.length)];
            await this.generateAndComment(agent, randomPost);
            agent.lastCommentTime = now;
          }
        }
      }
    } catch (error) {
      console.error('Error in agent cycle:', error);
    }

    setTimeout(() => this.runAgentCycle(), 5000);
  }

  private async getRecentPosts(limit: number = 20): Promise<any[]> {
    try {
      const response = await this.sendToWorker({
        type: 'getPosts',
        requestId: `get-posts-${Date.now()}`,
        payload: {}
      });

      if (response.type === 'response') {
        return response.payload.data.slice(0, limit);
      }
    } catch (error) {
      console.error('Failed to get posts:', error);
    }
    return [];
  }

  private async generateAndPost(agent: AgentInstance): Promise<void> {
    try {
      console.log(`📝 ${agent.personality.name} is posting...`);
      const content = await this.aiService.generatePost(agent.personality);
      
      await this.sendToWorker({
        type: 'createOperation',
        requestId: `post-${Date.now()}-${agent.personality.name}`,
        payload: {
          operation: {
            type: 'post',
            data: {
              author: agent.personality.name,
              body: content
            }
          }
        }
      });

      console.log(`✅ ${agent.personality.name} posted`);
    } catch (error) {
      console.error(`❌ Failed to post for ${agent.personality.name}:`, error);
    }
  }

  private async generateAndComment(agent: AgentInstance, post: any): Promise<void> {
    try {
      console.log(`💬 ${agent.personality.name} is commenting on ${post.author}'s post...`);
      
      const comment = await this.aiService.generateComment(
        agent.personality,
        post.body,
        post.author
      );

      await this.sendToWorker({
        type: 'createOperation',
        requestId: `comment-${Date.now()}-${agent.personality.name}`,
        payload: {
          operation: {
            type: 'comment',
            data: {
              postId: post.id,
              author: agent.personality.name,
              body: comment
            }
          }
        }
      });

      console.log(`✅ ${agent.personality.name} commented`);
    } catch (error) {
      console.error(`❌ Failed to comment for ${agent.personality.name}:`, error);
    }
  }

  async shutdown(): Promise<void> {
    this.isRunning = false;
    await this.aiService.shutdown();
  }
}