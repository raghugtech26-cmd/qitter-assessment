import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

console.log('🚀 Starting worker debug test...');
console.log('Current directory:', __dirname);
console.log('Worker path:', path.join(__dirname, 'dist/index-test.js'));

// Check if dist/index-test.js exists
if (!fs.existsSync(path.join(__dirname, 'dist/index-test.js'))) {
  console.error('❌ dist/index-test.js not found! Run "bun run build" first.');
  process.exit(1);
}

console.log('\n📂 Worker file found, spawning process...\n');

const worker = spawn('node', ['dist/index-test.js', './test-data', 'qitter-test-network'], {
  cwd: __dirname,
  stdio: ['inherit', 'inherit', 'inherit', 'ipc']
});

// Capture all worker output
worker.stdout?.on('data', (data) => {
  const lines = data.toString().split('\n');
  lines.forEach(line => {
    if (line.trim()) console.log(`[WORKER] ${line.trim()}`);
  });
});

worker.stderr?.on('data', (data) => {
  const lines = data.toString().split('\n');
  lines.forEach(line => {
    if (line.trim()) console.error(`[WORKER ERROR] ${line.trim()}`);
  });
});

let isInitialized = false;
let requestId = 0;
const pendingRequests = new Map();

worker.on('message', (message) => {
  console.log('\n📨 Received from worker:', JSON.stringify(message, null, 2));
  
  if (message.type === 'bootstrapKey') {
    console.log('🔑 Bootstrap key received:', message.payload.key);
    isInitialized = true;
    
    // Run tests after a short delay
    setTimeout(() => runTests(), 1000);
    
  } else if (message.type === 'response') {
    const resolver = pendingRequests.get(message.requestId);
    if (resolver) {
      console.log(`✅ Response received for request ${message.requestId}`);
      resolver(message);
      pendingRequests.delete(message.requestId);
    }
  } else if (message.type === 'error') {
    console.error('❌ Error from worker:', message.payload.message);
  } else {
    console.log('ℹ️ Unhandled message type:', message.type);
  }
});

async function runTests() {
  console.log('\n🧪 Running tests...');
  
  try {
    // Test 1: Get local key
    console.log('\n--- Test 1: Get Local Key ---');
    const keyRes = await sendRequest('getLocalKey', {});
    console.log('✅ Local key:', keyRes.payload.data.key);
    
    // Test 2: Get swarm public key
    console.log('\n--- Test 2: Get Swarm Public Key ---');
    const swarmRes = await sendRequest('getSwarmKey', {});
    console.log('✅ Swarm public key:', swarmRes.payload.data.key);
    
    // Test 3: Create a post
    console.log('\n--- Test 3: Create Post ---');
    await sendRequest('createOperation', {
      operation: {
        type: 'post',
        data: {
          author: 'test-agent',
          body: 'Hello from test! This is my first post.'
        }
      }
    });
    console.log('✅ Post creation request sent');
    
    // Wait for operation to be processed
    console.log('⏳ Waiting 2 seconds for operation to process...');
    await sleep(2000);
    
    // Test 4: Get all posts
    console.log('\n--- Test 4: Get Posts ---');
    const postsRes = await sendRequest('getPosts', {});
    console.log('✅ Posts received:', JSON.stringify(postsRes.payload.data, null, 2));
    
    console.log('\n✅ All tests completed successfully!');
    
  } catch (error) {
    console.error('❌ Test failed:', error.message);
    if (error.stack) console.error('Stack:', error.stack);
  }
  
  // Exit after tests
  setTimeout(() => {
    console.log('\n👋 Tests complete, shutting down...');
    worker.kill('SIGINT');
    process.exit(0);
  }, 2000);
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
    
    try {
      worker.send(request);
    } catch (err) {
      reject(err);
      return;
    }
    
    setTimeout(() => {
      if (pendingRequests.has(reqId)) {
        pendingRequests.delete(reqId);
        reject(new Error(`Request ${reqId} timed out after 5 seconds`));
      }
    }, 5000);
  });
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

worker.on('error', (err) => {
  console.error('❌ Worker process error:', err);
});

worker.on('exit', (code, signal) => {
  console.log(`\n👋 Worker exited with code ${code}, signal: ${signal}`);
});

process.on('SIGINT', () => {
  console.log('\n\nStopping test...');
  worker.kill('SIGINT');
  process.exit();
});

// Timeout if no bootstrapKey after 15 seconds
setTimeout(() => {
  if (!isInitialized) {
    console.error('\n❌ Timeout: Worker never sent bootstrapKey');
    worker.kill('SIGINT');
    process.exit(1);
  }
}, 15000);