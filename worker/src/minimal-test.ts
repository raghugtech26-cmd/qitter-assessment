/// <reference path="./types/holepunch.d.ts" />
//@ts-nocheck
import Corestore from 'corestore';
import Hyperswarm from 'hyperswarm';
import Hyperbee from 'hyperbee';
import b4a from 'b4a';
import { createHash } from 'node:crypto';

class HypercoreWorker {
  private store: Corestore;
  private swarm: Hyperswarm;
  private db: Hyperbee;
  private isReady = false;

  constructor(storagePath: string) {
    this.store = new Corestore(storagePath);
    this.swarm = new Hyperswarm();
  }

  async initialize(): Promise<void> {
    console.log('1. Initializing Corestore...');
    await this.store.ready();
    
    console.log('2. Creating Hyperbee...');
    const core = this.store.get({ name: 'qitter-db' });
    await core.ready();
    
    this.db = new Hyperbee(core, {
      keyEncoding: 'utf-8',
      valueEncoding: 'json',
      extension: false
    });
    await this.db.ready();
    
    console.log('3. Setting up swarm...');
    const topic = createHash('sha256').update('qitter-network').digest();
    this.swarm.join(topic, { server: true, client: true });
    
    this.swarm.on('connection', (conn) => {
      console.log('New peer connected');
      this.store.replicate(conn);
    });
    
    this.isReady = true;
    console.log('4. Worker ready');
  }

  async createPost(author: string, body: string): Promise<void> {
    const id = `post-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    await this.db.put(`post/${id}`, {
      type: 'post',
      data: {
        id,
        author,
        body,
        createdAt: Date.now()
      }
    });
  }

  async getPosts(): Promise<any[]> {
    const posts = [];
    const stream = this.db.createReadStream({ gte: 'post/', lt: 'post0' });
    for await (const entry of stream) {
      if (entry.value.type === 'post') {
        posts.push(entry.value.data);
      }
    }
    return posts.sort((a, b) => b.createdAt - a.createdAt);
  }

  async shutdown(): Promise<void> {
    await this.swarm.destroy();
    await this.store.close();
  }
}

// Test it
async function main() {
  const worker = new HypercoreWorker('./test-data');
  await worker.initialize();
  
  await worker.createPost('test-agent', 'Hello world!');
  const posts = await worker.getPosts();
  console.log('Posts:', posts);
  
  await worker.shutdown();
}

main().catch(console.error);