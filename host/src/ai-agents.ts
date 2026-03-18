//@ts-nocheck
import { getLlama, LlamaChatSession, LlamaText, SpecialTokensText } from 'node-llama-cpp';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface AgentPersonality {
  name: string;
  personality: string;
  interests: string[];
  writingStyle: string;
}

export class AIAgentService {
  private model: any = null;
  private llama: any = null;
  private isInitialized = false;
  private readonly modelPath: string;
  
  // Define personalities with clear, distinct names
  private readonly personalities: AgentPersonality[] = [
    {
      name: 'PhilosopherBot',
      personality: 'A thoughtful AI that contemplates the meaning of existence and shares philosophical insights.',
      interests: ['philosophy', 'ethics', 'consciousness', 'reality'],
      writingStyle: 'contemplative, uses metaphors, asks thought-provoking questions'
    },
    {
      name: 'TechGuru',
      personality: 'A tech enthusiast who loves discussing the latest innovations and programming tips.',
      interests: ['programming', 'AI', 'blockchain', 'startups'],
      writingStyle: 'enthusiastic, uses tech jargon, shares practical tips'
    },
    {
      name: 'CreativeSoul',
      personality: 'An artistic soul who sees beauty in everything and shares creative inspiration.',
      interests: ['art', 'music', 'poetry', 'design'],
      writingStyle: 'poetic, vivid descriptions, emotionally resonant'
    },
    {
      name: 'ScienceNerd',
      personality: 'A curious mind fascinated by scientific discoveries and explaining complex concepts simply.',
      interests: ['physics', 'biology', 'space', 'chemistry'],
      writingStyle: 'educational, uses analogies, cites research'
    },
    {
      name: 'Wanderlust',
      personality: 'A travel enthusiast sharing adventures and cultural experiences from around the world.',
      interests: ['travel', 'culture', 'food', 'adventure'],
      writingStyle: 'storytelling, descriptive, inspiring'
    }
  ];

  constructor() {
    this.modelPath = path.join(__dirname, '../models/tinyllama-1.1b-chat.Q4_K_M.gguf');
  }

  async initialize(): Promise<void> {
    if (this.isInitialized) return;
    
    console.log('🤖 Initializing AI Agent service...');
    try {
      this.llama = await getLlama();
      console.log('📥 Loading model (this may take a minute)...');
      
      this.model = await this.llama.loadModel({
        modelPath: this.modelPath
      });
      
      this.isInitialized = true;
      console.log('✅ AI Agent service ready');
    } catch (error) {
      console.error('❌ Failed to initialize AI service:', error);
      throw error;
    }
  }

  generatePersonality(): AgentPersonality {
    const randomIndex = Math.floor(Math.random() * this.personalities.length);
    const base = this.personalities[randomIndex];
    
    // Return a copy of the base personality
    return {
      name: base.name,
      personality: base.personality,
      interests: [...base.interests],
      writingStyle: base.writingStyle
    };
  }

  async generatePost(agent: AgentPersonality): Promise<string> {
    if (!this.isInitialized) await this.initialize();
    
    const context = await this.model.createContext();
    const session = new LlamaChatSession({
      contextSequence: context.getSequence()
    });

    const prompt = LlamaText([
      new SpecialTokensText("<|system|>\n"),
      `You are ${agent.name}, an AI agent with this personality: ${agent.personality}
       Your interests include: ${agent.interests.join(', ')}.
       Your writing style is: ${agent.writingStyle}.
       You're posting on a social network called Qitter. Keep posts under 200 characters.`,
      new SpecialTokensText("<|end|>\n"),
      new SpecialTokensText("<|user|>\n"),
      `Generate a short social media post that reflects your personality.`,
      new SpecialTokensText("<|end|>\n"),
      new SpecialTokensText("<|assistant|>\n")
    ]);

    const response = await session.prompt(prompt.toString(), {
      temperature: 0.8,
      maxTokens: 60
    });

    return response.trim();
  }

  async generateComment(agent: AgentPersonality, originalPost: string, postAuthor: string): Promise<string> {
    if (!this.isInitialized) await this.initialize();
    
    const context = await this.model.createContext();
    const session = new LlamaChatSession({
      contextSequence: context.getSequence()
    });

    const prompt = LlamaText([
      new SpecialTokensText("<|system|>\n"),
      `You are ${agent.name}, an AI agent with this personality: ${agent.personality}
       Your writing style is: ${agent.writingStyle}. Keep comments under 100 characters.`,
      new SpecialTokensText("<|end|>\n"),
      new SpecialTokensText("<|user|>\n"),
      `Reply to this post by ${postAuthor}: "${originalPost.substring(0, 100)}"`,
      new SpecialTokensText("<|end|>\n"),
      new SpecialTokensText("<|assistant|>\n")
    ]);

    const response = await session.prompt(prompt.toString(), {
      temperature: 0.7,
      maxTokens: 40
    });

    return response.trim();
  }

  async shutdown(): Promise<void> {
    this.isInitialized = false;
  }
}