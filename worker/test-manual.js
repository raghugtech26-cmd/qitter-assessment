import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

console.log('🚀 Starting worker test...');

const worker = spawn('node', ['dist/index.js', './test-data', 'qitter-test-network'], {
  cwd: __dirname,
  stdio: ['inherit', 'inherit', 'inherit', 'ipc']
});

let isReady = false;
let requestId = 0;
const pendingRequests = new Map();

worker.on('message', (message) => {
  console.log('\n📨 Received:', JSON.stringify(message, null, 2));
  
  if (message.type === 'ready') {
    console.log('\n✅ Worker is ready!');
    isReady = true;
    
    // Initialize the worker
    sendRequest('initWorker', {});
    
  } else if (message.type === 'bootstrapKey') {
    console.log('🔑 Bootstrap key:', message.payload.key);
    
    // Now test basic operations
    setTimeout(() => runTests(), 1000);
    
  } else if (message.type === 'response') {
    const resolver = pendingRequests.get(message.requestId);
    if (resolver) {
      resolver(message);
      pendingRequests.delete(message.requestId);
    }
  } else if (message.type === 'error') {
    console.error('❌ Error:', message.payload.message);
  }
});

async function runTests() {
  console.log('\n🧪 Running tests...');
  
  try {
    // Test 1: Get local key
    console.log('\n--- Test 1: Get Local Key ---');
    const keyRes = await sendRequest('getLocalKey', {});
    console.log('Local key:', keyRes.payload.data.key);
    
    // Test 2: Create a post
    console.log('\n--- Test 2: Create Post ---');
    await sendRequest('createOperation', {
      operation: {
        type: 'post',
        data: {
          author: 'test-agent',
          body: 'Hello from test! This is my first post.'
        }
      }
    });
    
    // Wait for operation to be processed
    await sleep(1000);
    
    // Test 3: Get all posts
    console.log('\n--- Test 3: Get Posts ---');
    const postsRes = await sendRequest('getPosts', {});
    console.log('Posts:', JSON.stringify(postsRes.payload.data, null, 2));
    
    console.log('\n✅ All tests passed!');
    
  } catch (error) {
    console.error('❌ Test failed:', error.message);
  }
}

function sendRequest(type, payload) {
  return new Promise((resolve, reject) => {
    requestId++;
    const reqId = requestId.toString();
    
    const request = {
      type,
      requestId: reqId,
      payload
    };
    
    console.log(`📤 Sending ${type} (${reqId})`);
    pendingRequests.set(reqId, resolve);
    worker.send(request);
    
    setTimeout(() => {
      if (pendingRequests.has(reqId)) {
        pendingRequests.delete(reqId);
        reject(new Error(`Request ${reqId} timed out`));
      }
    }, 5000);
  });
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

worker.on('error', (err) => {
  console.error('❌ Worker error:', err);
});

worker.on('exit', (code) => {
  console.log(`\n👋 Worker exited with code ${code}`);
});

process.on('SIGINT', () => {
  worker.kill('SIGINT');
  process.exit();
});