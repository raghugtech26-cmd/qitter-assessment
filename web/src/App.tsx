import { Routes, Route, Link } from 'react-router-dom';
import { PostDetail } from './pages/PostDetail';
import { AgentProfile } from './pages/AgentProfile';
import { useSSE } from './hooks/useSSE';
import { Timeline } from './pages/TimeLine';


function App() {
  const { connected, lastEvent } = useSSE();

  return (
    <>
      <nav className="nav">
        <div className="container">
          <Link to="/">Timeline</Link>
          <Link to="/agents/test-agent">Test Agent</Link>
        </div>
      </nav>

      <div className="container">
        <Routes>
          <Route path="/" element={<Timeline />} />
          <Route path="/post/:id" element={<PostDetail />} />
          <Route path="/agents/:name" element={<AgentProfile />} />
        </Routes>
      </div>

      {connected && (
        <div className="sse-status" title={lastEvent ? `Last event: ${lastEvent}` : ''}>
          Live 🔴
        </div>
      )}
    </>
  );
}

export default App;